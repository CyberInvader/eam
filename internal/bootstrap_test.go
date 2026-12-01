package bootstrap

import (
	"bufio"
	"context"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"

	"eam.studio/cloud/internal/app/infrastructure/config"
)

const testToken = "local-integration-fixture"
const chatBody = `{"projectId":"demo","revision":"version-7","appName":"Терминал","prompt":"Создай ТОиР","requirements":"Учёт активов","metadata":{"entities":[]},"history":[{"role":"user","text":"Мой терминал"}]}`

type transportFunc func(*http.Request) (*http.Response, error)

func (f transportFunc) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

type studioTest struct {
	t       *testing.T
	server  *httptest.Server
	browser *http.Client
}

func startStudio(t *testing.T, provider http.Handler) *studioTest {
	t.Helper()
	client := &http.Client{Transport: transportFunc(func(*http.Request) (*http.Response, error) {
		t.Error("unexpected provider call")
		return nil, fmt.Errorf("unexpected request")
	})}
	if provider != nil {
		upstream := httptest.NewServer(provider)
		t.Cleanup(upstream.Close)
		target, _ := url.Parse(upstream.URL)
		client.Transport = transportFunc(func(req *http.Request) (*http.Response, error) {
			if req.URL.String() != "https://api.openai.com/v1/responses" || req.Header.Get("Authorization") != "Bearer fixture-key" {
				return nil, fmt.Errorf("wrong upstream request")
			}
			local := req.Clone(req.Context())
			local.URL.Scheme = target.Scheme
			local.URL.Host = target.Host
			local.Host = target.Host
			return http.DefaultTransport.RoundTrip(local)
		})
	}
	s := httptest.NewUnstartedServer(nil)
	h, err := BuildHandler(config.AppConfig{PublicOrigin: "http://" + s.Listener.Addr().String(), AccessHash: fmt.Sprintf("%x", sha256.Sum256([]byte(testToken))), APIKey: "fixture-key", Model: "gpt-4.1"}, client)
	if err != nil {
		t.Fatal(err)
	}
	s.Config.Handler = h
	s.Start()
	t.Cleanup(s.Close)
	b := s.Client()
	b.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
	b.Timeout = 8 * time.Second
	return &studioTest{t, s, b}
}
func (s *studioTest) send(ctx context.Context, method, path, origin, body string, c *http.Cookie) *http.Response {
	s.t.Helper()
	req, err := http.NewRequestWithContext(ctx, method, s.server.URL+path, strings.NewReader(body))
	if err != nil {
		s.t.Fatal(err)
	}
	if origin != "" {
		req.Header.Set("Origin", origin)
	}
	if path == "/api/assistant/chat" {
		req.Header.Set("Content-Type", "application/json")
	} else {
		req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	}
	if c != nil {
		req.AddCookie(c)
	}
	resp, err := s.browser.Do(req)
	if err != nil {
		s.t.Fatal(err)
	}
	return resp
}
func expect(t *testing.T, r *http.Response, status int) string {
	t.Helper()
	defer r.Body.Close()
	buf, err := io.ReadAll(r.Body)
	if err != nil {
		t.Fatal(err)
	}
	if r.StatusCode != status {
		t.Fatalf("status %d, want %d", r.StatusCode, status)
	}
	return string(buf)
}
func (s *studioTest) login() *http.Cookie {
	s.t.Helper()
	r := s.send(context.Background(), "POST", "/auth/login", s.server.URL, "token="+testToken, nil)
	expect(s.t, r, 303)
	cs := r.Cookies()
	if len(cs) != 1 || cs[0].Value == testToken || !cs[0].HttpOnly || cs[0].SameSite != http.SameSiteStrictMode || cs[0].MaxAge != 28800 {
		s.t.Fatal("incorrect session cookie")
	}
	return cs[0]
}
func TestStudioRequiresSession(t *testing.T) {
	s := startStudio(t, nil)
	ctx := context.Background()
	for _, path := range []string{"/", "/app.js", "/studio-ui-kit.zip", "/airport-studio.package.json"} {
		r := s.send(ctx, "GET", path, "", "", nil)
		expect(t, r, 303)
		if r.Header.Get("Location") != "/login" {
			t.Fatal(path)
		}
	}
	expect(t, s.send(ctx, "GET", "/api/assistant/status", "", "", nil), 401)
	expect(t, s.send(ctx, "POST", "/api/assistant/chat", s.server.URL, chatBody, nil), 401)
	if !strings.Contains(expect(t, s.send(ctx, "GET", "/login", "", "", nil), 200), "Вход в Studio") {
		t.Fatal("missing login form")
	}
	expect(t, s.send(ctx, "POST", "/auth/login", "https://foreign.example", "token="+testToken, nil), 403)
	expect(t, s.send(ctx, "POST", "/auth/login", s.server.URL, "token=incorrect", nil), 401)
	cookie := s.login()
	if !strings.Contains(expect(t, s.send(ctx, "GET", "/", "", "", cookie), 200), "cloud-chat.js") {
		t.Fatal("missing live client")
	}
	expect(t, s.send(ctx, "GET", "/cloud-chat.js", "", "", cookie), 200)
	expect(t, s.send(ctx, "POST", "/api/assistant/chat", "https://foreign.example", chatBody, cookie), 403)
	expect(t, s.send(ctx, "POST", "/auth/logout", "https://foreign.example", "", cookie), 403)
	expect(t, s.send(ctx, "GET", "/api/assistant/status", "", "", cookie), 200)
	expect(t, s.send(ctx, "POST", "/auth/logout", s.server.URL, "", cookie), 303)
	expect(t, s.send(ctx, "GET", "/api/assistant/status", "", "", cookie), 401)
}
func TestLoginThrottleAndSecureCookie(t *testing.T) {
	s := startStudio(t, nil)
	for i := 0; i < 25; i++ {
		expect(t, s.send(context.Background(), "POST", "/auth/login", s.server.URL, "token=x", nil), 401)
	}
	expect(t, s.send(context.Background(), "POST", "/auth/login", s.server.URL, "token="+testToken, nil), 429)
	cfg := config.AppConfig{PublicOrigin: "https://studio.example.test", AccessHash: fmt.Sprintf("%x", sha256.Sum256([]byte(testToken))), APIKey: "fixture-key", Model: "gpt-4.1"}
	h, err := BuildHandler(cfg, http.DefaultClient)
	if err != nil {
		t.Fatal(err)
	}
	w := httptest.NewRecorder()
	req := httptest.NewRequest("POST", "/auth/login", strings.NewReader("token="+testToken))
	req.Header.Set("Origin", cfg.PublicOrigin)
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	h.ServeHTTP(w, req)
	if cs := w.Result().Cookies(); len(cs) != 1 || !cs[0].Secure {
		t.Fatal("HTTPS requires secure cookie")
	}
}

type frame struct {
	Type, Text, ProjectID, Revision string
	Specification                   json.RawMessage
}

func nextFrame(t *testing.T, reader *bufio.Reader) frame {
	t.Helper()
	line, err := reader.ReadString('\n')
	if err != nil {
		t.Fatal(err)
	}
	var f frame
	if err = json.Unmarshal([]byte(line), &f); err != nil {
		t.Fatal(err)
	}
	if f.ProjectID != "demo" || f.Revision != "version-7" {
		t.Fatalf("wrong project frame: %v", f)
	}
	return f
}
func TestStreamingChatAndToolProposal(t *testing.T) {
	release := make(chan struct{}, 1)
	s := startStudio(t, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var q struct {
			Model, Instructions              string
			ToolChoice                       string `json:"tool_choice"`
			Store, Stream, ParallelToolCalls bool
			Input                            []struct{ Role, Content string }
			Tools                            []struct {
				Name       string
				Parameters json.RawMessage
			}
		}
		if err := json.NewDecoder(r.Body).Decode(&q); err != nil {
			t.Error(err)
			return
		}
		if !q.Stream || q.Store || q.Model != "gpt-4.1" || !strings.Contains(q.Instructions, "интегратор") || len(q.Tools) != 1 || q.Tools[0].Name != "propose_studio_changes" || q.ToolChoice != "required" || strings.Contains(string(q.Tools[0].Parameters), `"preset"`) || !strings.Contains(string(q.Tools[0].Parameters), "entities") || len(q.Input) != 2 || !strings.Contains(q.Input[1].Content, "Учёт активов") {
			t.Error("missing Studio context or function schema")
		}
		var contract struct{ Properties map[string]json.RawMessage }
		if err := json.Unmarshal(q.Tools[0].Parameters, &contract); err != nil || contract.Properties["clarification"] != nil || !strings.Contains(string(contract.Properties["screens"]), `"anyOf"`) {
			t.Error("delegated generation must use the component-specific schema without clarification")
		}
		w.Header().Set("Content-Type", "text/event-stream")
		fmt.Fprint(w, "data: {\"type\":\"response.output_text.delta\",\"delta\":\"Готовлю\"}\n\n")
		w.(http.Flusher).Flush()
		select {
		case <-release:
		case <-r.Context().Done():
			return
		case <-time.After(4 * time.Second):
			t.Error("delta did not arrive before completion")
			return
		}
		fmt.Fprint(w, "data: "+`{"type":"response.output_item.added","item":{"type":"function_call"}}`+"\n\n")
		fmt.Fprint(w, "data: "+`{"type":"response.completed","response":{"status":"completed","output":[{"type":"message","content":[{"type":"output_text","text":"Готовлю план"}]},{"type":"function_call","name":"propose_studio_changes","arguments":"{\"mode\":\"extend\",\"entities\":[{\"name\":\"Замеры\",\"fields\":[]}]}"}]}}`+"\n\n")
	}))
	cookie := s.login()
	r := s.send(context.Background(), "POST", "/api/assistant/chat", s.server.URL, strings.Replace(chatBody, "{", `{"useDefaults":true,`, 1), cookie)
	defer r.Body.Close()
	if r.StatusCode != 200 || !strings.HasPrefix(r.Header.Get("Content-Type"), "application/x-ndjson") {
		t.Fatal("missing stream")
	}
	b := bufio.NewReader(r.Body)
	if f := nextFrame(t, b); f.Type != "delta" || f.Text != "Готовлю" {
		t.Fatal(f)
	}
	release <- struct{}{}
	if f := nextFrame(t, b); f.Type != "phase" {
		t.Fatal(f)
	}
	f := nextFrame(t, b)
	if f.Type != "done" || f.Text != "Готовлю план" || !strings.Contains(string(f.Specification), "Замеры") {
		t.Fatal(f)
	}
}
func TestInterruptedChatAndQuota(t *testing.T) {
	for _, code := range []int{200, 429} {
		t.Run(fmt.Sprint(code), func(t *testing.T) {
			s := startStudio(t, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.WriteHeader(code)
				if code == 200 {
					fmt.Fprint(w, "data: "+`{"type":"response.output_text.delta","delta":"Часть"}`+"\n\n")
				}
			}))
			r := s.send(context.Background(), "POST", "/api/assistant/chat", s.server.URL, chatBody, s.login())
			defer r.Body.Close()
			b := bufio.NewReader(r.Body)
			if code == 200 {
				nextFrame(t, b)
			}
			f := nextFrame(t, b)
			if f.Type != "error" || f.Specification != nil || code == 429 && !strings.Contains(f.Text, "квот") {
				t.Fatal(f)
			}
		})
	}
}
func TestCancelStreamReachesProvider(t *testing.T) {
	cancelled := make(chan struct{})
	s := startStudio(t, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprint(w, "data: "+`{"type":"response.output_text.delta","delta":"В процессе"}`+"\n\n")
		w.(http.Flusher).Flush()
		select {
		case <-r.Context().Done():
			close(cancelled)
		case <-time.After(4 * time.Second):
			t.Error("provider kept running")
		}
	}))
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	r := s.send(ctx, "POST", "/api/assistant/chat", s.server.URL, chatBody, s.login())
	nextFrame(t, bufio.NewReader(r.Body))
	cancel()
	r.Body.Close()
	select {
	case <-cancelled:
	case <-time.After(5 * time.Second):
		t.Fatal("cancel did not propagate")
	}
}

func TestLoginRestoresStudioLocation(t *testing.T) {
	s := startStudio(t, nil)
	ctx := context.Background()
	query := "?app=airport&view=assistant"
	r := s.send(ctx, "GET", "/"+query+"&next=https://invalid.example", "", "", nil)
	expect(t, r, 303)
	if r.Header.Get("Location") != "/login"+query {
		t.Fatal(r.Header.Get("Location"))
	}
	form := expect(t, s.send(ctx, "GET", "/login"+query, "", "", nil), 200)
	if !strings.Contains(form, "/auth/login?app=airport&amp;view=assistant") {
		t.Fatal("lost form location")
	}
	r = s.send(ctx, "POST", "/auth/login"+query, s.server.URL, "token="+testToken, nil)
	expect(t, r, 303)
	if r.Header.Get("Location") != "/"+query {
		t.Fatal("lost project after login")
	}
}
