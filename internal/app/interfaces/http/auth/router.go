package auth

import (
	"net/http"
	"net/url"
	"sync"
	"time"

	"eam.studio/cloud/internal/app/application/ports"
	"eam.studio/cloud/internal/app/application/usecases/login"
)

const cookieName = "eam_session"

type Router struct {
	access   ports.Access
	login    *login.LoginUseCase
	html     string
	secure   bool
	mu       sync.Mutex
	start    time.Time
	failures int
}

func New(mux *http.ServeMux, access ports.Access, uc *login.LoginUseCase, html string, secure bool) *Router {
	a := &Router{access: access, login: uc, html: html, secure: secure}
	mux.HandleFunc("GET /login", a.page)
	mux.HandleFunc("POST /auth/login", a.signIn)
	mux.HandleFunc("POST /auth/logout", a.logout)
	return a
}
func (a *Router) cookie(value string, age int) *http.Cookie {
	return &http.Cookie{Name: cookieName, Value: value, Path: "/", HttpOnly: true, Secure: a.secure, SameSite: http.SameSiteStrictMode, MaxAge: age}
}
func (a *Router) Authenticated(r *http.Request) bool {
	c, err := r.Cookie(cookieName)
	return err == nil && a.access.Active(c.Value, time.Now())
}
func (a *Router) page(w http.ResponseWriter, r *http.Request) {
	if a.Authenticated(r) {
		http.Redirect(w, r, "/"+StudioQuery(r), http.StatusSeeOther)
		return
	}
	a.render(w, r, 200, "")
}

// StudioQuery preserves only Studio's own navigation parameters across sign-in.
func StudioQuery(r *http.Request) string {
	raw := r.URL.Query()
	values := url.Values{}
	for _, key := range []string{"app", "env", "view", "class", "tab", "page"} {
		if value := raw.Get(key); value != "" && len(value) <= 200 {
			values.Set(key, value)
		}
	}
	if len(values) == 0 {
		return ""
	}
	return "?" + values.Encode()
}
