package middleware

import (
	"slices"
	"strings"
	"unicode/utf8"
)

func validateH3Variant(model string, body map[string]any) *mediaProblem {
	tiers := []string{"480P", "768P", "1080P", "4K"}
	fields := []string{"model", "prompt", "resolution", "duration", "image", "first_image", "last_image",
		"reference_images", "reference_audio", "fps", "seed", "n", "response_format", "user", "metadata"}
	cinema := model == "minimax-h3-cinema"
	if suffix, legacy := strings.CutPrefix(model, "video-minimaxH3-"); legacy {
		variant, tier, _ := strings.Cut(suffix, "-")
		sizes := map[string][2]int{"480p": {832, 480}, "768p": {1344, 768}, "1080p": {1920, 1080}, "4k": {3840, 2160}}
		size, ok := sizes[tier]
		if !ok || (variant != "fast" && variant != "cinema") {
			return mediaInvalid("model", "Use minimax-h3-fast or minimax-h3-cinema with a supported resolution.")
		}
		cinema = variant == "cinema"
		fields = append(fields, "width", "height")
		if value, exists := body["resolution"]; exists {
			resolution, _ := value.(string)
			if !strings.EqualFold(resolution, tier) {
				return mediaInvalid("resolution", "Resolution must match the model suffix.", strings.ToUpper(tier))
			}
		}
		for i, field := range []string{"width", "height"} {
			dimension := float64(size[i])
			if v, ok := body[field]; ok && !mediaNumber(v, dimension, dimension, true) {
				return mediaInvalid(field, "Omit this dimension or match the model suffix.")
			}
		}
	} else if !cinema && model != "minimax-h3-fast" {
		return mediaInvalid("model", "Use minimax-h3-fast or minimax-h3-cinema.")
	}
	if problem := mediaFields(body, "", fields...); problem != nil {
		return problem
	}
	if value, ok := body["resolution"]; ok {
		resolution, _ := value.(string)
		if !slices.Contains(tiers, strings.ToUpper(resolution)) {
			return mediaInvalid("resolution", "Unsupported resolution for this model.", tiers...)
		}
	}
	if v, ok := body["duration"]; ok && !mediaNumber(v, 1, 15, false) {
		return mediaInvalid("duration", "Use a number between 1 and 15 seconds.")
	}
	if v, ok := body["fps"]; ok && !mediaNumber(v, 1, 60, true) {
		return mediaInvalid("fps", "Use an integer between 1 and 60.")
	}
	if v, ok := body["seed"]; ok && !mediaNumber(v, 0, 2147483647, true) {
		return mediaInvalid("seed", "Use an integer between 0 and 2147483647.")
	}
	if v, ok := body["n"]; ok && !mediaNumber(v, 1, 1, true) {
		return mediaInvalid("n", "Only one video per request is supported.")
	}
	if v, ok := body["response_format"]; ok && v != "url" {
		return mediaInvalid("response_format", "Choose a supported format.", "url")
	}
	if v, ok := body["user"]; ok {
		text, _ := v.(string)
		if !mediaString(v) || utf8.RuneCountInString(text) > 200 {
			return mediaInvalid("user", "Use a non-empty string of at most 200 characters.")
		}
	}
	if value, ok := body["metadata"]; ok {
		if problem := validateH3VariantMetadata(value, fields, tiers); problem != nil {
			return problem
		}
	}
	if v, ok := body["prompt"]; ok {
		text, _ := v.(string)
		if !mediaString(v) || utf8.RuneCountInString(text) > 5000 {
			return mediaInvalid("prompt", "Use a non-empty prompt of at most 5000 characters.")
		}
	}

	return validateH3VariantInputs(body, cinema)
}

func validateH3VariantMetadata(value any, fields, tiers []string) *mediaProblem {
	meta, ok := value.(map[string]any)
	if !ok {
		return mediaInvalid("metadata", "Use a JSON object.")
	}
	// Tracking keys are extensible. Generation settings must not silently become tags.
	if _, ok := meta["resolution"]; ok {
		return mediaInvalid("metadata.resolution", "Set resolution at the top level.", tiers...)
	}
	for _, field := range append(fields, "first_frame", "last_frame", "first_frame_image", "last_frame_image",
		"reference_image", "reference_video", "background_image", "images", "content", "input", "parameters",
		"ratio", "aspect_ratio", "width", "height", "audio", "media") {
		if _, ok := meta[field]; ok {
			return mediaInvalid("metadata."+field, "Do not place generation parameters in metadata.")
		}
	}
	for _, field := range []string{"negative_prompt", "style"} {
		if v, ok := meta[field]; ok && !mediaString(v) {
			return mediaInvalid("metadata."+field, "Use a non-empty string.")
		}
	}
	if v, ok := meta["quality_level"]; ok && v != "auto" && v != "standard" && v != "high" {
		return mediaInvalid("metadata.quality_level", "Choose a supported quality level.", "auto", "standard", "high")
	}
	return nil
}

func validateH3VariantInputs(body map[string]any, cinema bool) *mediaProblem {
	hasInput := body["prompt"] != nil
	for _, field := range []string{"image", "first_image", "last_image", "reference_images", "reference_audio"} {
		value, exists := body[field]
		if !exists {
			continue
		}
		hasInput = true
		if field == "first_image" || field == "last_image" {
			if !cinema {
				return mediaInvalid(field, "Only the cinema model supports frame inputs.")
			}
			if body["image"] != nil {
				return mediaInvalid(field, "Do not combine frames with image.")
			}
		}
		items := []any{value}
		if field == "reference_images" {
			if body["image"] != nil || body["first_image"] != nil || body["last_image"] != nil {
				return mediaInvalid(field, "Do not combine reference_images with a single image or frames.")
			}
			items, _ = value.([]any)
			if len(items) < 1 || len(items) > 9 {
				return mediaInvalid(field, "Use an array of 1 to 9 images.")
			}
		}
		if field == "reference_audio" {
			if clips, ok := value.([]any); ok {
				items = clips
			}
			if len(items) < 1 || len(items) > 3 {
				return mediaInvalid(field, "Provide 1 to 3 audio clips.")
			}
		}
		totalBytes := 0
		for _, item := range items {
			if !mediaInput(item) {
				return mediaInvalid(field, "Use a valid media URL, Base64 value or data URI.")
			}
			// Remote files are never fetched for validation. Inline size is known
			// from the validated Base64 payload, even without padding.
			text, _ := item.(string)
			if strings.HasPrefix(text, "https://") || strings.HasPrefix(text, "http://") {
				continue
			}
			if _, encoded, ok := strings.Cut(text, ","); ok {
				text = encoded
			}
			size := len(strings.TrimRight(text, "=")) * 3 / 4
			totalBytes += size
			if field == "reference_audio" {
				if size > 8<<20 {
					return mediaInvalid(field, "Each inline audio clip must be at most 8 MiB.")
				}
			} else if size > 12<<20 || totalBytes > 48<<20 {
				return mediaInvalid(field, "Inline images must be at most 12 MiB each and 48 MiB in total.")
			}
		}
	}
	if !hasInput {
		return mediaMissing("prompt")
	}
	return nil
}
