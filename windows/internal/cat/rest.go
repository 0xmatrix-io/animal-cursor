package cat

import (
	"math/rand/v2"
	"slices"
)

var restActions = [...]string{"groom", "scratch", "watch", "knead", "yawn"}

// A mouse event resets the clock but keeps the unused part of the shuffle.
// Even short pauses reveal a different action next time.
type restRoutine struct {
	phase, previous string
	start, until    float64
	bag, played     []string
	remaining       int
	random          func() float64
}

func (r *restRoutine) draw() float64 {
	if r.random != nil {
		return r.random()
	}
	return rand.Float64()
}

func (r *restRoutine) refill() {
	r.bag = slices.Clone(restActions[:])
	for i := len(r.bag) - 1; i > 0; i-- {
		j := int(r.draw() * float64(i+1))
		r.bag[i], r.bag[j] = r.bag[j], r.bag[i]
	}
	// When a nap split the old bag, a new bag can start in the middle of a
	// sitting. Keep actions already seen in this sitting until the next one.
	if len(r.played) > 0 {
		next := 0
		for i, name := range r.bag {
			if !slices.Contains(r.played, name) {
				r.bag[next], r.bag[i] = r.bag[i], r.bag[next]
				next++
			}
		}
	} else if r.bag[0] == r.previous {
		j := 1 + int(r.draw()*float64(len(r.bag)-1))
		r.bag[0], r.bag[j] = r.bag[j], r.bag[0]
	}
}

func (r *restRoutine) sit(start float64) {
	r.played = r.played[:0]
	r.remaining = 1 + int(r.draw()*float64(len(restActions)))
	r.begin("sit", start, 1.8)
}

func (r *restRoutine) begin(name string, start, duration float64) {
	r.phase, r.start, r.until = name, start, start+duration
}

func (r *restRoutine) next() {
	switch r.phase {
	case "idle":
		r.sit(r.until)
	case "pause":
		if r.remaining == 0 {
			r.begin("lie", r.until, Clips["lie"].Duration)
			return
		}
		fallthrough
	case "sit":
		if len(r.bag) == 0 {
			r.refill()
		}
		r.previous, r.bag = r.bag[0], r.bag[1:]
		r.played = append(r.played, r.previous)
		r.remaining--
		r.begin(r.previous, r.until, Clips[r.previous].Duration)
	case "lie":
		r.begin("sleep", r.until, 12+8*r.draw())
	case "sleep":
		r.begin("wake", r.until, Clips["wake"].Duration)
	case "wake":
		r.begin("idle", r.until, 3)
	default:
		pause := 1.2
		if r.remaining > 0 {
			pause = 1.8 + 1.8*r.draw()
		}
		r.begin("pause", r.until, pause)
	}
}

func (r *restRoutine) sample(now, lastActivity float64) (string, float64) {
	if r.phase == "" {
		r.sit(lastActivity + 3)
	}
	// Advance on the original deadlines even if timer ticks are coalesced.
	for now >= r.until {
		r.next()
	}
	if r.phase == "pause" {
		return "sit", r.start - Clips["sit"].Duration
	}
	return r.phase, r.start
}

func facesPointerSide(name string) bool {
	switch name {
	case "sit", "lie", "sleep", "wake", "scrollUp", "scrollDown":
		return true
	}
	return slices.Contains(restActions[:], name)
}
