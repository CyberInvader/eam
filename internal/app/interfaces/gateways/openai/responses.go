// Package openai translates the Responses wire protocol to Studio chat events.
package openai

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"

	"eam.studio/cloud/internal/app/application/apperrors"
	"eam.studio/cloud/internal/app/application/dtos"
)

const endpoint = "https://api.openai.com/v1/responses"
const toolName = "propose_studio_changes"

type Gateway struct {
	client                   *http.Client
	key, model, instructions string
	schema, changesOnly      json.RawMessage
}

func New(client *http.Client, key, model, instructions string, schema json.RawMessage) (*Gateway, error) {
	var generator struct {
		Type                 string                     `json:"type"`
		Properties           map[string]json.RawMessage `json:"properties"`
		Required             []string                   `json:"required"`
		AdditionalProperties bool                       `json:"additionalProperties"`
	}
	if err := json.Unmarshal(schema, &generator); err != nil {
		return nil, err
	}
	delete(generator.Properties, "clarification")
	changesOnly, err := json.Marshal(generator)
	if err != nil {
		return nil, err
	}
	return &Gateway{client: client, key: key, model: model, instructions: instructions, schema: schema, changesOnly: changesOnly}, nil
}

type message struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}
type tool struct {
	Type        string          `json:"type"`
	Name        string          `json:"name"`
	Description string          `json:"description"`
	Parameters  json.RawMessage `json:"parameters"`
	Strict      bool            `json:"strict"`
}
type request struct {
	Model        string    `json:"model"`
	Instructions string    `json:"instructions"`
	Input        []message `json:"input"`
	Tools        []tool    `json:"tools"`
	ToolChoice   string    `json:"tool_choice,omitempty"`
	Parallel     bool      `json:"parallel_tool_calls"`
	Store        bool      `json:"store"`
	Stream       bool      `json:"stream"`
	MaxTokens    int       `json:"max_output_tokens"`
}
type studioContext struct {
	ProjectID    string          `json:"projectId"`
	Revision     string          `json:"revision"`
	AppName      string          `json:"appName"`
	Prompt       string          `json:"prompt"`
	Requirements string          `json:"requirements,omitempty"`
	Metadata     json.RawMessage `json:"metadata"`
	Feedback     string          `json:"validationFeedback,omitempty"`
}

func (g *Gateway) Stream(ctx context.Context, in dtos.ChatInput, emit dtos.Emit) error {
	payload, err := json.Marshal(studioContext{in.ProjectID, in.Revision, in.AppName, in.Prompt, in.Requirements, in.Metadata, in.Feedback})
	if err != nil {
		return apperrors.Invalid
	}
	messages := make([]message, 0, len(in.History)+1)
	for _, m := range in.History {
		messages = append(messages, message{m.Role, m.Text})
	}
	messages = append(messages, message{"user", string(payload)})
	choice := ""
	if in.RequireProposal || in.UseDefaults || in.Feedback != "" {
		choice = "required"
	}
	parameters, instructions := g.schema, g.instructions
	if in.UseDefaults {
		parameters = g.changesOnly
		instructions += "\nДля этой сборки пользователь поручил выбрать обратимые настройки самостоятельно. Вызови инструмент с рабочим предложением по имеющимся требованиям."
	}
	body, err := json.Marshal(request{ToolChoice: choice, Model: g.model, Instructions: instructions, Input: messages, Tools: []tool{{Type: "function", Name: toolName, Description: "Design the requested application in the open dev draft, including role-specific screens, components, bindings, rules and workflows. Use only the saved dev inventory as evidence of what exists. The integrator reviews the final proposal.", Parameters: parameters}}, Stream: true, MaxTokens: 10000})
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+g.key)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "text/event-stream")
	resp, err := g.client.Do(req)
	if err != nil {
		return apperrors.Upstream
	}
	defer resp.Body.Close()
	switch resp.StatusCode {
	case 200:
		return readStream(resp.Body, emit)
	case 401, 403, 404:
		return apperrors.Credentials
	case 429:
		return apperrors.Quota
	default:
		return apperrors.Upstream
	}
}
