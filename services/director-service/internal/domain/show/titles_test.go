package show

import "testing"

func TestNamesThatAreSpeltDifferentlyAreAlike(t *testing.T) {
	for _, example := range []struct {
		title, other string
		want         bool
	}{
		{"Chưa bao giờ", "chua bao gio trung quan", true},
		{"Chưa Bao Giờ (Official MV)", "Chưa bao giờ", true},
		{"Đêm trăng", "dem trang", true},
		{"Em", "Em của ngày hôm qua", false},
		{"Chưa bao giờ", "Bao giờ", true},
		{"Mưa", "Chưa mưa", false},
		{"Ngày mưa", "Ngày mưa rào", true},
		{"Ngày mưa", "Ngày mừa", true},
		{"Ngày mưa", "Ngày nắng", false},
		{"", "", false},
		{"Tu\u031b\u0300 khi co\u0301 em", "Từ khi có em", true},
	} {
		if got := AreTitlesAlike(example.title, example.other); got != example.want {
			t.Errorf("%q and %q: %t", example.title, example.other, got)
		}
	}
}
