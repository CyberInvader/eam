package login

import (
	"context"
	"eam.studio/cloud/internal/app/application/apperrors"
	"eam.studio/cloud/internal/app/application/dtos"
	"eam.studio/cloud/internal/app/application/ports"
	"errors"
	"testing"
	"time"
)

type loginAccess struct {
	ports.Access
	valid      bool
	issued     time.Time
	issueError error
}

func (a *loginAccess) Verify(string) bool { return a.valid }
func (a *loginAccess) Issue(now time.Time) (string, error) {
	a.issued = now
	return "session-fixture", a.issueError
}
func TestLogin(t *testing.T) {
	now := time.Unix(1800000000, 0)
	a := &loginAccess{}
	uc := NewLoginUseCase(a, func() time.Time { return now })
	in := dtos.LoginInput{Token: "test"}
	if _, err := uc.Execute(context.Background(), in); !errors.Is(err, apperrors.Denied) || !a.issued.IsZero() {
		t.Fatal("invalid token issued a session")
	}
	a.valid = true
	out, err := uc.Execute(context.Background(), in)
	if err != nil || out.Cookie != "session-fixture" || a.issued != now {
		t.Fatal(out, err)
	}
	a.issueError = apperrors.Busy
	if _, err = uc.Execute(context.Background(), in); !errors.Is(err, apperrors.Busy) {
		t.Fatal(err)
	}
}
