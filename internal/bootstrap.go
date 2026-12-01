package bootstrap

import (
	"context"
	"encoding/hex"
	"errors"
	"io/fs"
	"log"
	"net/http"
	"strings"
	"time"

	"eam.studio/cloud/assets"
	"eam.studio/cloud/internal/app/application/usecases/chat"
	"eam.studio/cloud/internal/app/application/usecases/login"
	"eam.studio/cloud/internal/app/infrastructure/config"
	"eam.studio/cloud/internal/app/interfaces/crypto"
	ai "eam.studio/cloud/internal/app/interfaces/gateways/openai"
	assist "eam.studio/cloud/internal/app/interfaces/http/assistant"
	"eam.studio/cloud/internal/app/interfaces/http/auth"
	web "eam.studio/cloud/public"
)

func BuildHandler(cfg config.AppConfig, client *http.Client) (http.Handler, error) {
	if err := cfg.Validate(); err != nil {
		return nil, err
	}
	data, err := hex.DecodeString(cfg.AccessHash)
	if err != nil {
		return nil, err
	}
	access := crypto.NewAccess([32]byte(data))
	mux := http.NewServeMux()
	loginHTML, err := assets.Files.ReadFile("login.html")
	if err != nil {
		return nil, err
	}
	guide, err := assets.Files.ReadFile("context/assistant.md")
	if err != nil {
		return nil, err
	}
	schema, err := assets.Files.ReadFile("context/specification.json")
	if err != nil {
		return nil, err
	}
	authAPI := auth.New(mux, access, login.NewLoginUseCase(access, time.Now), string(loginHTML), strings.HasPrefix(cfg.PublicOrigin, "https://"))
	gateway, err := ai.New(client, cfg.APIKey, cfg.Model, string(guide), schema)
	if err != nil {
		return nil, err
	}
	assist.New(mux, chat.NewStreamUseCase(gateway))
	files := http.FileServerFS(web.Files)
	mux.HandleFunc("GET /", func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/api/") || strings.HasPrefix(r.URL.Path, "/auth/") {
			http.NotFound(w, r)
			return
		}
		if r.URL.Path != "/" {
			stat, err := fs.Stat(web.Files, strings.TrimPrefix(r.URL.Path, "/"))
			if err != nil || stat.IsDir() {
				http.NotFound(w, r)
				return
			}
		}
		files.ServeHTTP(w, r)
	})
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "private, no-store")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "same-origin")
		w.Header().Set("X-Frame-Options", "DENY")
		if r.Method != "GET" && r.Method != "HEAD" && r.Header.Get("Origin") != cfg.PublicOrigin {
			http.Error(w, "Неверный источник запроса.", 403)
			return
		}
		if r.URL.Path != "/login" && r.URL.Path != "/auth/login" && !authAPI.Authenticated(r) {
			if strings.HasPrefix(r.URL.Path, "/api/") {
				http.Error(w, "Сессия завершена. Войдите в Studio.", 401)
				return
			}
			loginPath := "/login"
			if r.URL.Path == "/" || r.URL.Path == "/index.html" {
				loginPath += auth.StudioQuery(r)
			}
			http.Redirect(w, r, loginPath, http.StatusSeeOther)
			return
		}
		mux.ServeHTTP(w, r)
	}), nil
}
func RunService(ctx context.Context, cfg config.AppConfig) error {
	client := &http.Client{Timeout: 145 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	handler, err := BuildHandler(cfg, client)
	if err != nil {
		return err
	}
	server := &http.Server{Addr: cfg.Address, Handler: handler, ReadHeaderTimeout: 8 * time.Second, ReadTimeout: 20 * time.Second, IdleTimeout: 60 * time.Second, WriteTimeout: 165 * time.Second, MaxHeaderBytes: 32768}
	done := make(chan struct{})
	go func() {
		<-ctx.Done()
		closing, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		_ = server.Shutdown(closing)
		close(done)
	}()
	log.Printf("Studio listening on %s", cfg.Address)
	err = server.ListenAndServe()
	if errors.Is(err, http.ErrServerClosed) {
		<-done
		return nil
	}
	return err
}
