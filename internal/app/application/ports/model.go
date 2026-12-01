package ports

import (
	"context"

	"eam.studio/cloud/internal/app/application/dtos"
)

type Model interface {
	Stream(context.Context, dtos.ChatInput, dtos.Emit) error
}
