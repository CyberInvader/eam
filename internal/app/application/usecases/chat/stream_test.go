package chat

import (
	"context"
	"eam.studio/cloud/internal/app/application/apperrors"
	"eam.studio/cloud/internal/app/application/dtos"
	"errors"
	"testing"
)

type modelFunc func(context.Context, dtos.ChatInput, dtos.Emit) error

func (f modelFunc) Stream(ctx context.Context, in dtos.ChatInput, emit dtos.Emit) error {
	return f(ctx, in, emit)
}
func validChat() dtos.ChatInput {
	return dtos.ChatInput{ProjectID: "p", Revision: "r", Prompt: "Q", Metadata: []byte("{}")}
}
func TestChatValidatesBeforeCallingProvider(t *testing.T) {
	uc := NewStreamUseCase(modelFunc(func(context.Context, dtos.ChatInput, dtos.Emit) error { t.Fatal("unexpected call"); return nil }))
	for _, change := range []func(*dtos.ChatInput){
		func(i *dtos.ChatInput) { i.Revision = "" }, func(i *dtos.ChatInput) { i.History = []dtos.Message{{Role: "system", Text: "x"}} }, func(i *dtos.ChatInput) { i.Prompt = " " }, func(i *dtos.ChatInput) { i.Metadata = []byte("{") },
	} {
		in := validChat()
		change(&in)
		if err := uc.Execute(context.Background(), in, nil); !errors.Is(err, apperrors.Invalid) {
			t.Fatal(err)
		}
	}
}
func TestConcurrentRequestsReleaseSlots(t *testing.T) {
	entered := make(chan struct{}, 3)
	release := make(chan struct{})
	uc := NewStreamUseCase(modelFunc(func(context.Context, dtos.ChatInput, dtos.Emit) error { entered <- struct{}{}; <-release; return nil }))
	done := make(chan error, 3)
	for i := 0; i < 3; i++ {
		go func() { done <- uc.Execute(context.Background(), validChat(), nil) }()
		<-entered
	}
	if err := uc.Execute(context.Background(), validChat(), nil); !errors.Is(err, apperrors.Busy) {
		t.Fatal(err)
	}
	close(release)
	for i := 0; i < 3; i++ {
		if err := <-done; err != nil {
			t.Fatal(err)
		}
	}
	if err := uc.Execute(context.Background(), validChat(), nil); err != nil {
		t.Fatal(err)
	}
}
