package chat

import (
	"context"
	"encoding/json"
	"strings"

	"eam.studio/cloud/internal/app/application/apperrors"
	"eam.studio/cloud/internal/app/application/dtos"
	"eam.studio/cloud/internal/app/application/ports"
)

type StreamUseCase struct {
	model ports.Model
	slots chan struct{}
}

func NewStreamUseCase(model ports.Model) *StreamUseCase {
	return &StreamUseCase{model: model, slots: make(chan struct{}, 3)}
}
func (u *StreamUseCase) Execute(ctx context.Context, in dtos.ChatInput, emit dtos.Emit) error {
	if in.ProjectID == "" || len(in.ProjectID) > 200 || len(in.Revision) > 200 || in.Revision == "" || len(in.AppName) > 1000 || strings.TrimSpace(in.Prompt) == "" || len(in.Prompt) > 96000 || len(in.Requirements) > 400000 || len(in.Metadata) > 240000 || !json.Valid(in.Metadata) || len(in.History) > 16 || len(in.Feedback) > 64000 {
		return apperrors.Invalid
	}
	for _, m := range in.History {
		if (m.Role != "user" && m.Role != "assistant") || len(m.Text) > 16000 {
			return apperrors.Invalid
		}
	}
	select {
	case u.slots <- struct{}{}:
		defer func() { <-u.slots }()
	default:
		return apperrors.Busy
	}
	return u.model.Stream(ctx, in, emit)
}
