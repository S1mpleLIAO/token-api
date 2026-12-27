package middleware

import (
	"net/http"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
)

// Only local, public vocabulary belongs here. Never embed a plugin exception,
// a provider response, or client-supplied values in a media error.
type mediaProblem struct {
	Code       string   `json:"code"`
	Type       string   `json:"type"`
	Message    string   `json:"message"`
	Param      string   `json:"param,omitempty"`
	Supported  []string `json:"supported,omitempty"`
	RequestID  string   `json:"request_id"`
	messageKey string
}

func mediaInvalid(field, message string, supported ...string) *mediaProblem {
	code := "invalid_parameter"
	if field == "resolution" || field == "parameters.resolution" || field == "metadata.resolution" {
		code = "invalid_resolution"
	}
	return &mediaProblem{Code: code, Type: "invalid_request_error", Param: field, Message: message, Supported: supported}
}

func mediaMissing(field string) *mediaProblem {
	return &mediaProblem{Code: "missing_parameter", Type: "invalid_request_error", Param: field, Message: field + " is required."}
}

// Only translate a key chosen here. TaskError.Code and Message can both be
// controlled by a remote service and must never be used as translation keys.
func (p *mediaProblem) publicMessage(c *gin.Context) string {
	args := map[string]any{"Param": p.Param, "Allowed": strings.Join(p.Supported, ", "), "Detail": p.Message}
	key := p.messageKey
	if key == "" {
		switch p.Code {
		case "missing_parameter":
			key = i18n.MsgMediaMissingParameter
		case "unknown_parameter":
			key = i18n.MsgMediaUnknownParameter
		case "invalid_resolution":
			switch {
			case p.Param == "metadata.resolution":
				key = i18n.MsgMediaMisplacedResolution
			case len(p.Supported) > 0:
				key = i18n.MsgMediaInvalidResolution
			default:
				key = i18n.MsgMediaInvalidParameter
			}
		default:
			key = i18n.MsgMediaInvalidParameter
		}
		if key == i18n.MsgMediaInvalidParameter && len(p.Supported) > 0 {
			args["Detail"] = i18n.T(c, i18n.MsgMediaAllowedValues, args)
		}
	}
	return i18n.T(c, key, args)
}

func mediaFailure(status int, code string) *mediaProblem {
	failure := func(kind, key string) *mediaProblem {
		return &mediaProblem{Type: kind, Code: strings.TrimPrefix(key, "media."), messageKey: key}
	}
	switch code {
	case "insufficient_user_quota", "pre_consume_token_quota_failed":
		return failure("quota_error", i18n.MsgMediaInsufficientQuota)
	case "get_channel_failed", "channel_no_available_key", "model_price_error":
		return failure("server_error", i18n.MsgMediaModelUnavailable)
	case "fail_to_fetch_task":
		if status >= 400 && status < 500 && status != 429 {
			return failure("invalid_request_error", i18n.MsgMediaTaskRejected)
		}
	}
	switch status {
	case http.StatusUnauthorized:
		return failure("authentication_error", i18n.MsgMediaAuthenticationFailed)
	case http.StatusForbidden:
		return failure("permission_error", i18n.MsgMediaPermissionDenied)
	case http.StatusNotFound:
		return failure("invalid_request_error", i18n.MsgMediaTaskNotFound)
	case http.StatusConflict:
		return failure("invalid_request_error", i18n.MsgMediaRequestConflict)
	case http.StatusRequestEntityTooLarge:
		return failure("invalid_request_error", i18n.MsgMediaRequestTooLarge)
	case http.StatusTooManyRequests:
		return failure("rate_limit_error", i18n.MsgMediaRateLimitExceeded)
	case http.StatusServiceUnavailable:
		return failure("server_error", i18n.MsgMediaModelUnavailable)
	case http.StatusBadGateway:
		return failure("server_error", i18n.MsgMediaModelServiceError)
	case http.StatusGatewayTimeout, http.StatusRequestTimeout:
		return failure("server_error", i18n.MsgMediaTaskTimeout)
	}
	if status >= 400 && status < 500 {
		return failure("invalid_request_error", i18n.MsgMediaInvalidRequest)
	}
	return failure("server_error", i18n.MsgMediaTaskServiceError)
}

func protectMediaResponse(c *gin.Context) *mediaWriter {
	if w, ok := c.Writer.(*mediaWriter); ok {
		return w
	}
	w := &mediaWriter{ResponseWriter: c.Writer, ctx: c}
	c.Writer = w
	return w
}

func rejectMedia(c *gin.Context, p *mediaProblem) {
	protectMediaResponse(c).problem = p
	c.AbortWithStatusJSON(http.StatusBadRequest, gin.H{})
}

// Keep a final guard for failures raised outside the task responder, e.g.
// the rate limiter. Raw error bodies are never parsed or forwarded.
type mediaWriter struct {
	gin.ResponseWriter
	ctx     *gin.Context
	problem *mediaProblem
	handled bool
}

func (w *mediaWriter) Write(b []byte) (int, error) {
	if w.Status() < 400 {
		return w.ResponseWriter.Write(b)
	}
	if !w.handled {
		w.handled = true
		h := w.Header()
		for name := range h {
			switch http.CanonicalHeaderKey(name) {
			case common.RequestIdKey, "Vary", "Content-Encoding", "Retry-After", "Strict-Transport-Security", "X-Content-Type-Options":
			default:
				if !strings.HasPrefix(http.CanonicalHeaderKey(name), "Access-Control-") {
					delete(h, name)
				}
			}
		}
		h.Set("Content-Type", "application/json; charset=utf-8")
		h.Set("Cache-Control", "no-store")
		problem := w.problem
		if problem == nil {
			problem = mediaFailure(w.Status(), "")
		}
		problem.RequestID = w.ctx.GetString(common.RequestIdKey)
		h.Set(common.RequestIdKey, problem.RequestID)
		problem.Message = problem.publicMessage(w.ctx)
		data, err := common.Marshal(gin.H{"error": problem})
		if err != nil {
			return 0, err
		}
		if _, err = w.ResponseWriter.Write(data); err != nil {
			return 0, err
		}
	}
	return len(b), nil
}

func (w *mediaWriter) WriteString(s string) (int, error) { return w.Write([]byte(s)) }

// MediaTaskFailure projects an authorized task into the public API shape.
// A failed task must never fall through to a renderer that includes Data,
// FailReason, platform, channel or the original response headers.
func MediaTaskFailure(c *gin.Context, task *model.Task) gin.H {
	if task.Status != model.TaskStatusFailure || !mediaPlugin(string(task.Platform)) {
		return nil
	}
	c.Header("Cache-Control", "private, no-store")
	return gin.H{
		"task_id": task.TaskID, "status": "failed", "progress": task.Progress,
		"error": gin.H{
			"code": "generation_failed", "type": "task_error", "message": i18n.T(c, i18n.MsgMediaGenerationFailed),
			"request_id": c.GetString(common.RequestIdKey),
		},
	}
}
