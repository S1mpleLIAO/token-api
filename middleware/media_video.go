package middleware

import (
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/QuantumNous/new-api/i18n"
)

// Validate the original JSON before a decoder can discard an unknown field
// or fill a default. Only an omitted option may take its default.
func validateVideo(model string, body map[string]any, generic bool) *mediaProblem {
	wan := model == "wan3.0-video"
	tiers := []string{"768P", "2K"}
	ratios := []string{"adaptive", "16:9", "9:16", "1:1", "4:3", "3:4"}
	inputFields := []string{"prompt", "text", "content"}
	options := []string{"resolution", "duration", "ratio"}
	paramFields := []string{"resolution", "duration", "ratio"}
	lo, hi := 4, 15
	if wan {
		tiers = []string{"480P", "720P", "1080P"}
		lo, hi = 2, 30
		inputFields = append(inputFields, "media")
		paramFields = append(paramFields, "audio", "seed")
	} else {
		ratios = append(ratios, "21:9")
		inputFields = append(inputFields, "first_image", "last_image")
		paramFields = append(paramFields, "aigc_watermark")
	}
	// The generic task endpoint forwards the nested input and parameters
	// directly. Only the video endpoint normalizes top-level shortcuts.
	meta, _ := body["metadata"].(map[string]any)
	if generic {
		_, nested := meta["resolution"]
		_, flat := body["resolution"]
		if nested || flat {
			field := "resolution"
			if nested {
				field = "metadata.resolution"
			}
			issue := mediaInvalid(field, "Use parameters.resolution.", tiers...)
			issue.messageKey = i18n.MsgMediaGenericResolution
			return issue
		}
		for _, field := range []string{"prompt", "duration", "ratio", "aspect_ratio"} {
			if _, has := body[field]; has {
				return genericVideoField(field)
			}
		}
		if _, has := meta["ratio"]; has {
			return genericVideoField("metadata.ratio")
		}
	}
	if meta != nil {
		if _, has := meta["resolution"]; has {
			return mediaInvalid("metadata.resolution", "Set resolution at the top level or in parameters.", tiers...)
		}
		if _, has := meta["ratio"]; has {
			return mediaInvalid("metadata.ratio", "Use ratio at the top level or in parameters.", ratios...)
		}
		return mediaInvalid("metadata", "Use input for media and parameters for generation options.")
	}
	for _, name := range []string{"first_frame", "last_frame", "first_frame_image", "last_frame_image", "images", "reference_image", "reference_video", "background_image", "first_image", "last_image"} {
		if _, has := body[name]; has {
			if wan {
				return mediaInvalid(name, "Put frames and references in input.media.")
			}
			return mediaInvalid(name, "Use input.first_image and input.last_image for frames or input.content for references.")
		}
	}
	if _, has := body["aspect_ratio"]; has {
		return mediaInvalid("aspect_ratio", "Use ratio instead.", ratios...)
	}
	if _, has := body["audio"]; has && wan {
		return mediaInvalid("audio", "Use parameters.audio.")
	}
	if p := mediaFields(body, "", "model", "prompt", "input", "parameters", "duration", "resolution", "ratio"); p != nil {
		return p
	}
	input, ok := body["input"].(map[string]any)
	if _, has := body["input"]; has && !ok {
		return mediaInvalid("input", "Use a JSON object.")
	}
	if p := mediaFields(input, "input", inputFields...); p != nil {
		return p
	}
	params, ok := body["parameters"].(map[string]any)
	if _, has := body["parameters"]; has && !ok {
		return mediaInvalid("parameters", "Use a JSON object.")
	}
	if p := mediaFields(params, "parameters", paramFields...); p != nil {
		return p
	}
	ratio := ""
	for _, name := range options {
		field := name
		val, given := body[name]
		if v, has := params[name]; has {
			if given {
				issue := mediaInvalid("parameters."+name, "Provide "+name+" only once.")
				if name == "resolution" {
					issue.messageKey = i18n.MsgMediaDuplicateResolution
					issue.Supported = tiers
				}
				return issue
			}
			field = "parameters." + name
			val = v
		} else if !given {
			continue
		}
		switch name {
		case "resolution":
			s, _ := val.(string)
			if !slices.Contains(tiers, strings.ToUpper(s)) {
				return mediaInvalid(field, "Unsupported resolution for "+model+".", tiers...)
			}
		case "duration":
			if s, ok := val.(string); ok {
				if n, err := strconv.ParseUint(s, 10, 32); err == nil {
					val = float64(n)
				}
			}
			if !mediaNumber(val, float64(lo), float64(hi), true) {
				return mediaInvalid(field, "Use an integer from "+strconv.Itoa(lo)+" to "+strconv.Itoa(hi)+" seconds.")
			}
		case "ratio":
			ratio, _ = val.(string)
			if !slices.Contains(ratios, ratio) {
				return mediaInvalid(field, "Unsupported aspect ratio.", ratios...)
			}
		}
	}
	for _, key := range []string{"aigc_watermark", "audio"} {
		if v, has := params[key]; has {
			if _, ok := v.(bool); !ok {
				return mediaInvalid("parameters."+key, "Use true or false.")
			}
		}
	}
	if seed, has := params["seed"]; has && !mediaNumber(seed, 0, 2147483647, true) {
		return mediaInvalid("parameters.seed", "Use an integer between 0 and 2147483647.")
	}
	var prompt string
	if raw, has := body["prompt"]; has {
		if !mediaString(raw) {
			return mediaInvalid("prompt", "Provide non-empty text.")
		}
		prompt = raw.(string)
	}
	for _, key := range []string{"prompt", "text"} {
		if v, has := input[key]; has {
			if prompt != "" || !mediaString(v) {
				return mediaInvalid("input."+key, "Provide exactly one non-empty prompt.")
			}
			prompt = v.(string)
		}
	}
	if _, has := input["content"]; has && prompt != "" {
		return mediaInvalid("input.content", "Put the text in input.content and omit other prompt fields.")
	}
	if wan {
		return validateWanInput(input, prompt)
	}
	return validateH3Input(input, prompt, ratio)
}

func validateWanInput(input map[string]any, prompt string) *mediaProblem {
	if raw, has := input["content"]; has {
		items, _ := raw.([]any)
		if len(items) != 1 {
			return mediaInvalid("input.content", "Use one text item. Put media in input.media.")
		}
		text, _ := items[0].(map[string]any)
		if p := mediaFields(text, "input.content[0]", "type", "text"); p != nil {
			return p
		}
		if kind, ok := text["type"]; ok && kind != "text" {
			return mediaInvalid("input.content[0].type", "Use text. Put media in input.media.")
		}
		prompt, _ = text["text"].(string)
	}
	if !mediaString(prompt) {
		return mediaMissing("prompt")
	}
	if utf8.RuneCountInString(prompt) > 20000 {
		return mediaInvalid("prompt", "Use at most 20000 characters.")
	}
	raw, has := input["media"]
	if !has {
		return nil
	}
	items, ok := raw.([]any)
	if !ok || len(items) == 0 {
		return mediaInvalid("input.media", "Provide a non-empty media array.")
	}
	kinds := []string{"first_frame", "last_frame", "reference_image", "reference_video", "reference_audio", "file", "link"}
	for i, v := range items {
		field := "input.media[" + strconv.Itoa(i) + "]"
		item, _ := v.(map[string]any)
		if p := mediaFields(item, field, "type", "url"); p != nil {
			return p
		}
		kind, _ := item["type"].(string)
		if !slices.Contains(kinds, kind) {
			return mediaInvalid(field+".type", "Choose a valid media type.", kinds...)
		}
		if !mediaInput(item["url"]) {
			return mediaInvalid(field+".url", "Provide a media URL, Base64 value or data URI.")
		}
	}
	return nil
}

func validateH3Input(input map[string]any, prompt, ratio string) *mediaProblem {
	var first, last, photos, videos, audios int
	for _, name := range []string{"first_image", "last_image"} {
		if value, has := input[name]; has {
			if !mediaURL(value) {
				return mediaInvalid("input."+name, "Provide an HTTP or HTTPS image URL.")
			}
			if name == "first_image" {
				first++
			} else {
				last++
			}
		}
	}
	if raw, has := input["content"]; has {
		items, ok := raw.([]any)
		if !ok || len(items) == 0 {
			return mediaInvalid("input.content", "Provide an array with exactly one text item.")
		}
		for i, v := range items {
			field := "input.content[" + strconv.Itoa(i) + "]"
			item, _ := v.(map[string]any)
			kind, _ := item["type"].(string)
			if kind == "text" {
				if p := mediaFields(item, field, "type", "text"); p != nil {
					return p
				}
				if prompt != "" || !mediaString(item["text"]) {
					return mediaInvalid(field+".text", "Provide exactly one non-empty text item.")
				}
				prompt = item["text"].(string)
				continue
			}
			role, _ := item["role"].(string)
			switch kind {
			case "image_url":
				if _, has := item["role"]; !has {
					role = "first_frame"
				}
				switch role {
				case "first_frame":
					first++
				case "last_frame":
					last++
				case "reference_image":
					photos++
				default:
					return mediaInvalid(field+".role", "Choose an image role.", "first_frame", "last_frame", "reference_image")
				}
			case "video_url":
				if role != "reference_video" {
					return mediaInvalid(field+".role", "Use reference_video.")
				}
				videos++
			case "audio_url":
				if role != "reference_audio" {
					return mediaInvalid(field+".role", "Use reference_audio.")
				}
				audios++
			default:
				return mediaInvalid(field+".type", "Choose a content type.", "text", "image_url", "video_url", "audio_url")
			}
			if p := mediaFields(item, field, "type", "role", kind); p != nil {
				return p
			}
			part, _ := item[kind].(map[string]any)
			if p := mediaFields(part, field+"."+kind, "url"); p != nil {
				return p
			}
			if !mediaURL(part["url"]) {
				return mediaInvalid(field+"."+kind+".url", "Provide an HTTP or HTTPS URL.")
			}
		}
	}
	if prompt == "" {
		return mediaMissing("prompt")
	}
	if first > 1 || last > 1 {
		return mediaInvalid("input", "Provide at most one first frame and one last frame.")
	}
	if first+last > 0 && photos+videos+audios > 0 {
		return mediaInvalid("input", "Do not combine frame images with reference media.")
	}
	if photos > 9 {
		return mediaInvalid("input.content", "Use at most 9 images.")
	}
	if audios > 0 && photos+videos == 0 {
		return mediaInvalid("input.content", "Reference audio needs a reference image or video.")
	}
	if ratio == "adaptive" && first+last+photos+videos == 0 {
		return mediaInvalid("ratio", "For text-only video, omit ratio or select a fixed aspect ratio.")
	}
	return nil
}

func genericVideoField(field string) *mediaProblem {
	issue := mediaInvalid(field, "Use input.prompt, parameters.duration, parameters.ratio and parameters.resolution.")
	issue.messageKey = i18n.MsgMediaGenericVideoField
	return issue
}
