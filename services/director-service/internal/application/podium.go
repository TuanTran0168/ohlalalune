package application

import "context"

// podium knows which shows are being conducted here. Only the round that asks
// for the leases uses it, so it needs no lock.
type podium struct{ running map[string]performance }

// performance is one show that is being conducted.
type performance struct {
	revision   int64
	hasChanged chan struct{} // holds one, more news say nothing new
	leave      context.CancelFunc
	isOver     chan struct{}
}

func (performance performance) hasEnded() bool {
	select {
	case <-performance.isOver:
		return true
	default:
		return false
	}
}

// keepOnly starts what is new, wakes what has changed and leaves what somebody
// else conducts now.
func (podium podium) keepOnly(held []ConductedShow, begin func(ConductedShow) performance) {
	isHeld := make(map[string]bool, len(held))
	for _, conducted := range held {
		isHeld[conducted.ShowID] = true
		current, isRunning := podium.running[conducted.ShowID]
		switch {
		case !isRunning || current.hasEnded():
			podium.running[conducted.ShowID] = begin(conducted)
		case current.revision != conducted.Revision:
			current.revision = conducted.Revision
			podium.running[conducted.ShowID] = current
			select {
			case current.hasChanged <- struct{}{}:
			default:
			}
		}
	}
	for showID, current := range podium.running {
		if !isHeld[showID] {
			current.leave()
			delete(podium.running, showID)
		}
	}
}

func (podium podium) leaveAll() {
	for _, current := range podium.running {
		current.leave()
	}
	for _, current := range podium.running {
		<-current.isOver
	}
}
