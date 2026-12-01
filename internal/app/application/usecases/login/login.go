package login

import (
	"context"
	"time"

	"eam.studio/cloud/internal/app/application/apperrors"
	"eam.studio/cloud/internal/app/application/dtos"
	"eam.studio/cloud/internal/app/application/ports"
)

type LoginUseCase struct {
	access ports.Access
	now    func() time.Time
}

func NewLoginUseCase(access ports.Access, now func() time.Time) *LoginUseCase {
	return &LoginUseCase{access, now}
}
func (u *LoginUseCase) Execute(ctx context.Context, input dtos.LoginInput) (dtos.LoginOutput, error) {
	if !u.access.Verify(input.Token) {
		return dtos.LoginOutput{}, apperrors.Denied
	}
	token, err := u.access.Issue(u.now())
	if err != nil {
		return dtos.LoginOutput{}, err
	}
	return dtos.LoginOutput{Cookie: token}, nil
}
