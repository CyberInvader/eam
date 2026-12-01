package assistant

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"
	"time"

	"eam.studio/cloud/internal/app/application/apperrors"
	"eam.studio/cloud/internal/app/application/dtos"
)

type chatRequest struct {
	ProjectID    string          `json:"projectId"`
	Revision     string          `json:"revision"`
	AppName      string          `json:"appName"`
	Prompt       string          `json:"prompt"`
	Requirements string          `json:"requirements"`
	Metadata     json.RawMessage `json:"metadata"`
	History      []struct {
		Role string `json:"role"`
		Text string `json:"text"`
	} `json:"history"`
	Feedback        string `json:"feedback"`
	RequireProposal bool   `json:"requireProposal"`
	UseDefaults     bool   `json:"useDefaults"`
}
type frame struct {
	Code          string          `json:"code,omitempty"`
	Type          string          `json:"type"`
	Text          string          `json:"text,omitempty"`
	ProjectID     string          `json:"projectId"`
	Revision      string          `json:"revision"`
	Specification json.RawMessage `json:"specification,omitempty"`
}

func (r *Router) stream(w http.ResponseWriter, req *http.Request) {
	if !strings.HasPrefix(req.Header.Get("Content-Type"), "application/json") {
		http.Error(w, "Требуется JSON.", 415)
		return
	}
	req.Body = http.MaxBytesReader(w, req.Body, 1024*1024)
	var v chatRequest
	dec := json.NewDecoder(req.Body)
	dec.DisallowUnknownFields()
	if dec.Decode(&v) != nil || dec.Decode(&struct{}{}) != io.EOF {
		http.Error(w, "Некорректный или слишком большой запрос.", 400)
		return
	}
	input := dtos.ChatInput{ProjectID: v.ProjectID, Revision: v.Revision, AppName: v.AppName, Prompt: v.Prompt, Requirements: v.Requirements, Metadata: v.Metadata, Feedback: v.Feedback, RequireProposal: v.RequireProposal, UseDefaults: v.UseDefaults}
	for _, m := range v.History {
		input.History = append(input.History, dtos.Message{Role: m.Role, Text: m.Text})
	}
	w.Header().Set("Content-Type", "application/x-ndjson; charset=utf-8")
	w.Header().Set("X-Accel-Buffering", "no")
	control := http.NewResponseController(w)
	emit := func(e dtos.ChatEvent) error {
		if err := json.NewEncoder(w).Encode(frame{Type: e.Kind, Text: e.Text, ProjectID: v.ProjectID, Revision: v.Revision, Specification: e.Specification, Code: e.Code}); err != nil {
			return err
		}
		return control.Flush()
	}
	ctx, cancel := context.WithTimeout(req.Context(), 150*time.Second)
	defer cancel()
	if err := r.uc.Execute(ctx, input, emit); err != nil && req.Context().Err() == nil {
		result := apperrors.Upstream
		var ae *apperrors.Error
		if errors.As(err, &ae) {
			result = ae
		}
		_ = emit(dtos.ChatEvent{Kind: "error", Text: result.Message, Code: result.Code()})
	}
}
