package dtos

type Message struct{ Role, Text string }
type ChatInput struct {
	ProjectID, Revision, AppName, Prompt, Requirements string
	// Metadata is a JSON projection of Studio definitions supplied by the browser.
	Metadata        []byte
	RequireProposal bool
	UseDefaults     bool
	History         []Message
	// Feedback lets Studio return validation errors and the rejected specification.
	Feedback string
}
type ChatEvent struct {
	Kind, Text, Code string
	Specification    []byte
}
type Emit func(ChatEvent) error
type LoginInput struct{ Token string }
type LoginOutput struct{ Cookie string }
