package middleware

import (
	"math"
	"net/http"
	"net/url"
	"slices"
	"strings"

	"github.com/MoeForge/moego/base64"
	"github.com/MoeForge/moego/ojson"
	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/dto"
	"github.com/QuantumNous/new-api/pkg/jsplugin"
	"github.com/gin-gonic/gin"
)

func mediaString(value any) bool {
	s, ok := value.(string)
	return ok && strings.TrimSpace(s) != ""
}

func mediaNumber(value any, min, max float64, integer bool) bool {
	n, ok := value.(float64)
	return ok && n >= min && n <= max && (!integer || math.Trunc(n) == n)
}

// Do not echo arbitrary field names. They may contain tokens or URLs.
func mediaFields(obj map[string]any, prefix string, allowed ...string) *mediaProblem {
	for name := range obj {
		if !slices.Contains(allowed, name) {
			if prefix == "" {
				prefix = "body"
			}
			return &mediaProblem{Code: "unknown_parameter", Type: "invalid_request_error", Param: prefix,
				Message: "Unexpected field in " + prefix + ".", Supported: allowed}
		}
	}
	return nil
}

func mediaURL(value any) bool {
	s, ok := value.(string)
	if !ok || (!strings.HasPrefix(s, "https://") && !strings.HasPrefix(s, "http://")) || strings.ContainsAny(s, " \t\r\n") {
		return false
	}
	u, err := url.Parse(s)
	return err == nil && u.Hostname() != "" && u.User == nil
}

// Syntax only. Do not fetch client URLs and do not allocate a second copy of
// an inline file just to validate the request.
func mediaInput(value any) bool {
	if mediaURL(value) {
		return true
	}
	s, ok := value.(string)
	if !ok || s == "" {
		return false
	}
	if strings.HasPrefix(s, "data:") {
		header, payload, found := strings.Cut(s, ",")
		if !found || !strings.HasSuffix(header, ";base64") {
			return false
		}
		s = payload
	}
	for _, enc := range []*base64.Encoding{base64.StdEncoding, base64.RawStdEncoding} {
		if n, err := enc.ValidateString(s); err == nil && n > 0 {
			return true
		}
	}
	return false
}

func mediaPlugin(key string) bool { return key == "modelverse" || key == "yingzuo" }

// A JSON decoder keeps only the last occurrence of a field. Check the
// original object as well so e.g. a repeated "parameters" cannot silently
// remove a resolution. All supported options are at most five levels deep.
func repeatedMediaField(obj ojson.Result, depth int) bool {
	if depth > 5 || obj.Type != ojson.JSON {
		return false
	}
	seen := map[string]bool{}
	duplicate := false
	obj.ForEach(func(k, v ojson.Result) bool {
		if k.Type == ojson.String {
			if seen[k.Str] {
				duplicate = true
				return false
			}
			seen[k.Str] = true
		}
		duplicate = repeatedMediaField(v, depth+1)
		return !duplicate
	})
	return duplicate
}

func checkMediaBody(c *gin.Context, key string, body map[string]any, raw []byte, generic bool) *mediaProblem {
	// A query option must not be ignored while the JSON decoder defaults it.
	if c.Request.URL.RawQuery != "" {
		query := c.Request.URL.Query()
		for _, field := range []string{"resolution", "duration", "ratio", "aspect_ratio", "prompt", "audio", "input", "parameters", "voice", "text", "seed", "fps", "n", "metadata", "first_image", "last_image", "reference_images"} {
			if query.Has(field) {
				return mediaInvalid(field, "Move this parameter from the URL to the JSON body.")
			}
		}
	}
	if issue := validateMediaRequest(key, c.Request.URL.Path, body, generic); issue != nil {
		return issue
	}
	if generic {
		storage, err := common.GetBodyStorage(c)
		if err != nil {
			return mediaInvalid("body", "Use a JSON object.")
		}
		raw, err = storage.Bytes()
		if err != nil {
			return mediaInvalid("body", "Use a JSON object.")
		}
	}
	if repeatedMediaField(ojson.GetBytesNoCopy(raw, "@this"), 0) {
		return mediaInvalid("body", "Provide each JSON field only once.")
	}
	return nil
}

// The shared and native routes decode before dispatch. The older generic
// task entry instead takes a plugin-ready body, without the flat shortcuts.
func validateMediaRequest(key, path string, body map[string]any, generic bool) *mediaProblem {
	model, _ := body["model"].(string)
	if model == "" {
		return mediaMissing("model")
	}
	if key == "yingzuo" {
		return validateH3Variant(model, body)
	}
	if !generic && strings.HasSuffix(path, "/audio/speech") != (model == "IndexTTS-2.5") {
		return mediaInvalid("model", "Choose a model matching the requested operation.")
	}
	switch model {
	case "IndexTTS-2.5":
		return validateSpeech(body)
	case "MiniMax-H3", "wan3.0-video":
		return validateVideo(model, body, generic)
	default:
		return mediaInvalid("model", "Choose a supported model for this operation.")
	}
}

// An ingress hook can replace the body after the first check. Validate the
// replacement before calculating usage or constructing any upstream request.
func recheckMedia(c *gin.Context, raw any, text []byte, generic bool) *dto.TaskError {
	value, _ := c.Get(jsplugin.ContextKeyPinnedPlugin)
	pinned, ok := value.(jsplugin.PinnedPlugin)
	if !ok || pinned.Plugin == nil || !mediaPlugin(pinned.Plugin.Meta.Key) {
		return nil
	}
	body, _ := raw.(map[string]any)
	if !generic {
		body, _ = body["value"].(map[string]any)
	}
	if issue := checkMediaBody(c, pinned.Plugin.Meta.Key, body, text, generic); issue != nil {
		protectMediaResponse(c).problem = issue
		return &dto.TaskError{Code: issue.Code, Message: issue.Message, StatusCode: http.StatusBadRequest, LocalError: true, NoRetry: true}
	}
	return nil
}
