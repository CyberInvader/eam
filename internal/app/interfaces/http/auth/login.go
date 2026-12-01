package auth

import (
	"errors"
	"html"
	"net/http"
	"strings"
	"time"

	"eam.studio/cloud/internal/app/application/apperrors"
	"eam.studio/cloud/internal/app/application/dtos"
	"eam.studio/cloud/internal/app/interfaces/crypto"
)

func (a *Router) render(w http.ResponseWriter, r *http.Request, status int, msg string) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'")
	w.WriteHeader(status)
	_, _ = w.Write([]byte(strings.NewReplacer("{{error}}", html.EscapeString(msg), "{{query}}", html.EscapeString(StudioQuery(r))).Replace(a.html)))
}
func (a *Router) signIn(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, 2048)
	if r.ParseForm() != nil {
		a.render(w, r, 400, "Проверьте токен.")
		return
	}
	// One audience, one limiter: proxy headers cannot create extra attempts.
	a.mu.Lock()
	if time.Since(a.start) >= time.Minute {
		a.start = time.Now()
		a.failures = 0
	}
	if a.failures >= 25 {
		a.mu.Unlock()
		w.Header().Set("Retry-After", "60")
		a.render(w, r, 429, "Слишком много попыток. Подождите минуту.")
		return
	}
	out, err := a.login.Execute(r.Context(), dtos.LoginInput{Token: r.PostForm.Get("token")})
	if err != nil {
		a.failures++
	}
	a.mu.Unlock()
	if err != nil {
		var appErr *apperrors.Error
		if errors.As(err, &appErr) {
			a.render(w, r, appErr.HTTPStatus(), appErr.Message)
		} else {
			a.render(w, r, 500, "Не удалось открыть сессию.")
		}
		return
	}
	http.SetCookie(w, a.cookie(out.Cookie, int(crypto.Lifetime.Seconds())))
	http.Redirect(w, r, "/"+StudioQuery(r), http.StatusSeeOther)
}
