package bootstrap

import (
	"errors"
	"testing"
)

func TestTheKnownPasswordOnlyWorksOnADevelopersMachine(t *testing.T) {
	for name, test := range map[string]struct {
		environment map[string]string
		username    string
		err         error
	}{
		"local":               {map[string]string{"LOCAL_STAFF_USERNAME": "admin", "LOCAL_STAFF_PASSWORD": "known", "IS_SECURE": "false"}, "admin", nil},
		"for guests":          {map[string]string{"LOCAL_STAFF_USERNAME": "admin", "LOCAL_STAFF_PASSWORD": "known", "IS_SECURE": "true"}, "", errNotLocal},
		"nobody said":         {map[string]string{"LOCAL_STAFF_USERNAME": "admin", "LOCAL_STAFF_PASSWORD": "known"}, "", errNotLocal},
		"nobody is asked for": {map[string]string{}, "", nil},
	} {
		account, err := ReadLocalStaff(func(key string) string { return test.environment[key] })
		if !errors.Is(err, test.err) || account.Username != test.username {
			t.Errorf("%s: %+v, %v", name, account, err)
		}
	}
	if _, err := ReadLocalStaff(func(key string) string {
		return map[string]string{"LOCAL_STAFF_USERNAME": "admin", "IS_SECURE": "false"}[key]
	}); err == nil {
		t.Error("an account without a password")
	}
}
