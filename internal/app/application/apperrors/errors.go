package apperrors

type Error struct {
	Kind    string
	code    string
	Status  int
	Message string
}

func (e *Error) Error() string { return e.Message }

func (e *Error) HTTPStatus() int { return e.Status }
func (e *Error) Code() string    { return e.code }
func (e *Error) Is(target error) bool {
	other, ok := target.(*Error)
	return ok && e.code == other.code
}

var Denied = &Error{"UnauthorizedError", "invalid_token", 401, "Токен не подошёл."}
var Busy = &Error{"RateLimitError", "studio_busy", 429, "Слишком много запросов. Попробуйте позже."}
var Invalid = &Error{"ValidationError", "invalid_chat_input", 400, "Проверьте размер запроса, историю и контекст проекта."}
var Upstream = &Error{"GatewayError", "provider_incomplete", 502, "Не удалось получить полный ответ модели. Повторите запрос."}
var Credentials = &Error{"GatewayError", "provider_credentials", 502, "Проверьте API-ключ, доступ к модели и OPENAI_MODEL на сервере."}
var Quota = &Error{"RateLimitError", "provider_quota", 429, "OpenAI вернул ограничение запросов или квоты. Проверьте лимит и биллинг API-проекта."}
