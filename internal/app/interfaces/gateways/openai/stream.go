package openai

import (
	"bufio"
	"encoding/json"
	"io"
	"strings"

	"eam.studio/cloud/internal/app/application/apperrors"
	"eam.studio/cloud/internal/app/application/dtos"
)

type outputItem struct {
	Type      string `json:"type"`
	Name      string `json:"name"`
	Arguments string `json:"arguments"`
	Content   []struct {
		Type    string `json:"type"`
		Text    string `json:"text"`
		Refusal string `json:"refusal"`
	} `json:"content"`
}
type event struct {
	Type     string     `json:"type"`
	Delta    string     `json:"delta"`
	Item     outputItem `json:"item"`
	Response struct {
		Status string       `json:"status"`
		Output []outputItem `json:"output"`
	} `json:"response"`
}

func readStream(body io.Reader, emit dtos.Emit) error {
	scanner := bufio.NewScanner(io.LimitReader(body, 8<<20))
	scanner.Buffer(make([]byte, 4096), 2<<20)
	var data strings.Builder
	for scanner.Scan() {
		line := scanner.Text()
		if strings.HasPrefix(line, "data:") {
			data.WriteString(strings.TrimPrefix(strings.TrimPrefix(line, "data:"), " "))
			data.WriteByte('\n')
			continue
		}
		if line != "" || data.Len() == 0 {
			continue
		}
		var e event
		if json.Unmarshal([]byte(data.String()), &e) != nil {
			return apperrors.Upstream
		}
		data.Reset()
		switch e.Type {
		case "response.output_text.delta", "response.refusal.delta":
			if err := emit(dtos.ChatEvent{Kind: "delta", Text: e.Delta}); err != nil {
				return err
			}
		case "response.output_item.added":
			if e.Item.Type == "function_call" {
				if err := emit(dtos.ChatEvent{Kind: "phase", Text: "Готовлю изменения проекта…"}); err != nil {
					return err
				}
			}
		case "response.failed", "response.incomplete", "error":
			return apperrors.Upstream
		case "response.completed":
			if e.Response.Status != "completed" {
				return apperrors.Upstream
			}
			return finish(e.Response.Output, emit)
		}
	}
	// EOF without response.completed is an interrupted reply; never expose a partial proposal.
	return apperrors.Upstream
}
func finish(items []outputItem, emit dtos.Emit) error {
	var text strings.Builder
	var spec []byte
	for _, item := range items {
		switch item.Type {
		case "message":
			for _, part := range item.Content {
				if part.Type == "output_text" {
					text.WriteString(part.Text)
				} else if part.Type == "refusal" {
					text.WriteString(part.Refusal)
				}
			}
		case "function_call":
			if spec != nil || item.Name != toolName || !json.Valid([]byte(item.Arguments)) {
				return apperrors.Upstream
			}
			spec = []byte(item.Arguments)
		}
	}
	if spec == nil && text.Len() == 0 {
		return apperrors.Upstream
	}
	return emit(dtos.ChatEvent{Kind: "done", Text: text.String(), Specification: spec})
}
