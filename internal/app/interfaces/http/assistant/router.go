package assistant

import (
	"net/http"

	"eam.studio/cloud/internal/app/application/usecases/chat"
)

type Router struct{ uc *chat.StreamUseCase }

func New(mux *http.ServeMux, uc *chat.StreamUseCase) {
	r := &Router{uc}
	mux.HandleFunc("POST /api/assistant/chat", r.stream)
	mux.HandleFunc("GET /api/assistant/status", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"live":true,"mcp":false}`))
	})
}
