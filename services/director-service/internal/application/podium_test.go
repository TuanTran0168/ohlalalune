package application

import (
	"slices"
	"testing"
)

func TestThePodiumFollowsTheLeases(t *testing.T) {
	var begun, left []string
	stage := podium{running: map[string]performance{}}
	begin := func(conducted ConductedShow) performance {
		begun = append(begun, conducted.ShowID)
		isOver := make(chan struct{})
		return performance{
			revision: conducted.Revision, hasChanged: make(chan struct{}, 1), isOver: isOver,
			leave: func() { left = append(left, conducted.ShowID); close(isOver) },
		}
	}
	news := func(showID string) int { return len(stage.running[showID].hasChanged) }

	stage.keepOnly([]ConductedShow{{"a", 1}, {"b", 1}}, begin)
	stage.keepOnly([]ConductedShow{{"a", 1}, {"b", 2}}, begin)
	stage.keepOnly([]ConductedShow{{"a", 1}, {"b", 3}}, begin)
	if !slices.Equal(begun, []string{"a", "b"}) || news("a") != 0 || news("b") != 1 {
		t.Fatalf("begun %v, news %d and %d", begun, news("a"), news("b"))
	}
	// Somebody else holds "a" now, and "b" is done but still on the list.
	close(stage.running["b"].isOver)
	stage.keepOnly([]ConductedShow{{"b", 3}}, begin)
	if !slices.Equal(left, []string{"a"}) || !slices.Equal(begun, []string{"a", "b", "b"}) {
		t.Fatalf("left %v, begun %v", left, begun)
	}
	stage.leaveAll()
	if !slices.Equal(left, []string{"a", "b"}) {
		t.Fatalf("left %v", left)
	}
}
