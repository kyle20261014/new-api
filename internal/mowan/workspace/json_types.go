package workspace

import (
	"database/sql/driver"
	"fmt"
	"strings"

	"github.com/QuantumNous/new-api/common"
)

// scanJSONBytes normalizes SQL driver values across SQLite, MySQL, and PostgreSQL.
func scanJSONBytes(val any) ([]byte, error) {
	if val == nil {
		return nil, nil
	}
	switch v := val.(type) {
	case []byte:
		return v, nil
	case string:
		return []byte(v), nil
	default:
		return nil, fmt.Errorf("unsupported JSON scan type %T", val)
	}
}

// JSONStringSlice stores a JSON array of strings.
// CRITICAL PG RULE: Value() MUST return string (never []byte) so PostgreSQL
// simple-protocol drivers do not encode it as bytea.
type JSONStringSlice []string

func (s *JSONStringSlice) Scan(val any) error {
	raw, err := scanJSONBytes(val)
	if err != nil {
		return err
	}
	trimmed := strings.TrimSpace(string(raw))
	if trimmed == "" || trimmed == "null" {
		*s = JSONStringSlice{}
		return nil
	}
	var parsed []string
	if err := common.Unmarshal([]byte(trimmed), &parsed); err != nil {
		return err
	}
	if parsed == nil {
		parsed = []string{}
	}
	*s = JSONStringSlice(parsed)
	return nil
}

func (s JSONStringSlice) Value() (driver.Value, error) {
	items := []string(s)
	if items == nil {
		items = []string{}
	}
	encoded, err := common.Marshal(items)
	if err != nil {
		return nil, err
	}
	return string(encoded), nil
}

// JSONIntSliceMap stores map[string][]int as a JSON object string (PG-safe).
type JSONIntSliceMap map[string][]int

func (m *JSONIntSliceMap) Scan(val any) error {
	raw, err := scanJSONBytes(val)
	if err != nil {
		return err
	}
	trimmed := strings.TrimSpace(string(raw))
	if trimmed == "" || trimmed == "null" {
		*m = JSONIntSliceMap{}
		return nil
	}
	var parsed map[string][]int
	if err := common.Unmarshal([]byte(trimmed), &parsed); err != nil {
		return err
	}
	if parsed == nil {
		parsed = map[string][]int{}
	}
	*m = JSONIntSliceMap(parsed)
	return nil
}

func (m JSONIntSliceMap) Value() (driver.Value, error) {
	items := map[string][]int(m)
	if items == nil {
		items = map[string][]int{}
	}
	encoded, err := common.Marshal(items)
	if err != nil {
		return nil, err
	}
	return string(encoded), nil
}

// JSONIntMap stores map[string]int as a JSON object string (PG-safe).
type JSONIntMap map[string]int

func (m *JSONIntMap) Scan(val any) error {
	raw, err := scanJSONBytes(val)
	if err != nil {
		return err
	}
	trimmed := strings.TrimSpace(string(raw))
	if trimmed == "" || trimmed == "null" {
		*m = JSONIntMap{}
		return nil
	}
	var parsed map[string]int
	if err := common.Unmarshal([]byte(trimmed), &parsed); err != nil {
		return err
	}
	if parsed == nil {
		parsed = map[string]int{}
	}
	*m = JSONIntMap(parsed)
	return nil
}

func (m JSONIntMap) Value() (driver.Value, error) {
	items := map[string]int(m)
	if items == nil {
		items = map[string]int{}
	}
	encoded, err := common.Marshal(items)
	if err != nil {
		return nil, err
	}
	return string(encoded), nil
}
