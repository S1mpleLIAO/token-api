package middleware

import (
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"
)

func validateSpeech(body map[string]any) *mediaProblem {
	if _, present := body["voice"]; present {
		return mediaInvalid("voice", "Use input.text and parameters.voice with source and voice_id or asset_id.")
	}
	if p := mediaFields(body, "", "model", "input", "text", "parameters"); p != nil {
		return p
	}
	// The legacy top-level text and input.text must never compete for billing.
	text, supplied := body["text"]
	field := "text"
	if raw, ok := body["input"]; ok {
		input, ok := raw.(map[string]any)
		if !ok {
			return mediaInvalid("input", "Use an object containing input.text.")
		}
		if p := mediaFields(input, "input", "text"); p != nil {
			return p
		}
		if supplied {
			return mediaInvalid("text", "Provide input.text or text only once.")
		}
		text, supplied = input["text"]
		field = "input.text"
	}
	if !supplied {
		return mediaMissing("input.text")
	}
	value, ok := text.(string)
	if !ok || utf8.RuneCountInString(value) > 2000 ||
		!strings.ContainsFunc(value, func(r rune) bool { return unicode.IsLetter(r) || unicode.IsDigit(r) }) {
		return mediaInvalid(field, "Provide 1 to 2000 characters including a letter or digit.")
	}

	raw, supplied := body["parameters"]
	if !supplied {
		return mediaMissing("parameters.voice")
	}
	params, ok := raw.(map[string]any)
	if !ok {
		return mediaInvalid("parameters", "Use an object containing parameters.voice.")
	}
	if p := mediaFields(params, "parameters", "voice", "language", "speed", "auto_emotion",
		"emotion_description", "emotion_strength", "emotion_vector", "emotion_vector_mode", "pronunciations"); p != nil {
		return p
	}
	if p := validateSpeechVoice(params); p != nil {
		return p
	}
	if language, ok := params["language"]; ok {
		switch language {
		case "ZH", "EN", "JA", "ES", "AR":
		default:
			return mediaInvalid("parameters.language", "Choose a supported language.", "ZH", "EN", "JA", "ES", "AR")
		}
	}
	if speed, ok := params["speed"]; ok && !mediaNumber(speed, 0, 0, false) && !mediaNumber(speed, 0.5, 2, false) {
		return mediaInvalid("parameters.speed", "Use 0 for normal speed or a number between 0.5 and 2.")
	}
	if p := validateSpeechEmotion(params); p != nil {
		return p
	}
	if raw, ok := params["pronunciations"]; ok {
		return validatePronunciations(raw)
	}
	return nil
}

func validateSpeechVoice(params map[string]any) *mediaProblem {
	raw, ok := params["voice"]
	if !ok {
		return mediaMissing("parameters.voice")
	}
	voice, ok := raw.(map[string]any)
	if !ok {
		return mediaInvalid("parameters.voice", "Provide an object with source and voice_id or asset_id.")
	}
	if _, ok := voice["source"]; !ok {
		return mediaMissing("parameters.voice.source")
	}
	id := "voice_id"
	switch voice["source"] {
	case "preset", "custom":
	case "asset":
		id = "asset_id"
	default:
		return mediaInvalid("parameters.voice.source", "Choose a supported voice source.", "preset", "custom", "asset")
	}
	if p := mediaFields(voice, "parameters.voice", "source", id); p != nil {
		return p
	}
	if _, ok := voice[id]; !ok {
		return mediaMissing("parameters.voice." + id)
	}
	if !mediaString(voice[id]) {
		return mediaInvalid("parameters.voice."+id, "Provide a non-empty ID for the selected voice source.")
	}
	return nil
}

func validateSpeechEmotion(params map[string]any) *mediaProblem {
	if value, ok := params["auto_emotion"]; ok {
		if _, ok := value.(bool); !ok {
			return mediaInvalid("parameters.auto_emotion", "Use true or false.")
		}
	}
	if value, ok := params["emotion_strength"]; ok && !mediaNumber(value, 0, 1, false) {
		return mediaInvalid("parameters.emotion_strength", "Use a number between 0 and 1.")
	}
	description, described := params["emotion_description"]
	if described {
		text, ok := description.(string)
		if !ok || utf8.RuneCountInString(text) > 200 {
			return mediaInvalid("parameters.emotion_description", "Provide a string of up to 200 characters.")
		}
	}
	raw, provided := params["emotion_vector"]
	mode, hasMode := params["emotion_vector_mode"]
	if hasMode && (!provided || (mode != "single" && mode != "mixed")) {
		return mediaInvalid("parameters.emotion_vector_mode", "Use this mode with an emotion_vector.", "single", "mixed")
	}
	if !provided {
		return nil
	}
	if params["auto_emotion"] != false || described {
		return mediaInvalid("parameters.emotion_vector", "Set auto_emotion to false and omit emotion_description when using a vector.")
	}
	vector, ok := raw.([]any)
	if !ok || len(vector) != 8 {
		return mediaInvalid("parameters.emotion_vector", "Provide exactly eight numbers.")
	}
	sum, nonzero := 0.0, 0
	for _, item := range vector {
		weight, ok := item.(float64)
		if !ok || weight < 0 || weight > 0.8 {
			return mediaInvalid("parameters.emotion_vector", "Use numbers between 0 and 0.8.")
		}
		if weight > 0 {
			nonzero++
		}
		sum += weight
	}
	// Allow binary rounding at the inclusive decimal limit.
	if nonzero == 0 || sum > 0.8+1e-15 {
		return mediaInvalid("parameters.emotion_vector", "The sum must be positive and at most 0.8.")
	}
	if mode == "single" && nonzero != 1 {
		return mediaInvalid("parameters.emotion_vector_mode", "Single mode requires exactly one nonzero weight.")
	}
	return nil
}

func validatePronunciations(raw any) *mediaProblem {
	items, ok := raw.([]any)
	if !ok || len(items) > 100 {
		return mediaInvalid("parameters.pronunciations", "Provide an array of up to 100 pronunciation overrides.")
	}
	for i, item := range items {
		path := "parameters.pronunciations[" + strconv.Itoa(i) + "]"
		entry, ok := item.(map[string]any)
		if !ok {
			return mediaInvalid(path, "Provide an object with word, kind and value.")
		}
		if p := mediaFields(entry, path, "word", "kind", "value"); p != nil {
			return p
		}
		if word, ok := entry["word"].(string); !ok || strings.TrimSpace(word) == "" || utf8.RuneCountInString(word) > 64 {
			return mediaInvalid(path+".word", "Provide a word of 1 to 64 characters.")
		}
		switch entry["kind"] {
		case "pinyin", "alias", "cmu", "kana":
		default:
			return mediaInvalid(path+".kind", "Choose a supported pronunciation notation.", "pinyin", "alias", "cmu", "kana")
		}
		if value, ok := entry["value"].(string); !ok || strings.TrimSpace(value) == "" || utf8.RuneCountInString(value) > 512 {
			return mediaInvalid(path+".value", "Provide a pronunciation of 1 to 512 characters.")
		}
	}
	return nil
}
