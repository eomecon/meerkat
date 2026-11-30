package analysis

import (
	"testing"
	"time"

	"github.com/eomecon/meerkat/internal/domain"
)

func testPoints(n int, start, step float64) []domain.KlinePoint {
	points := make([]domain.KlinePoint, 0, n)
	day := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	for i := 0; i < n; i++ {
		close := start + float64(i)*step
		points = append(points, domain.KlinePoint{
			Date:   day.AddDate(0, 0, i).Format("2006-01-02"),
			Open:   close - 0.05,
			High:   close + 0.2,
			Low:    close - 0.2,
			Close:  close,
			Volume: 1000,
		})
	}
	return points
}

func TestResonanceEmpty(t *testing.T) {
	if got := Resonance(nil); got != nil {
		t.Fatalf("empty series should return nil, got %+v", got)
	}
}

func TestResonanceWarmup(t *testing.T) {
	got := Resonance(testPoints(20, 10, 0.1))
	if got == nil {
		t.Fatal("expected a signal during warm-up")
	}
	if got.Ready {
		t.Fatalf("20 bars should not be ready: %+v", got)
	}
	if got.Direction != "neutral" {
		t.Fatalf("warm-up direction should be neutral: %+v", got)
	}
	if len(got.Votes) != 0 {
		t.Fatalf("warm-up should not contain votes: %+v", got.Votes)
	}
}

func TestResonanceUptrend(t *testing.T) {
	got := Resonance(testPoints(120, 10, 0.1))
	if got == nil || !got.Ready {
		t.Fatalf("120 bars should produce a ready signal: %+v", got)
	}
	if got.Direction != "buy" {
		t.Fatalf("uptrend direction = %q, want buy", got.Direction)
	}
	if got.Score <= 0 || got.Alignment < 0.5 {
		t.Fatalf("unexpected uptrend scores: %+v", got)
	}
	if got.StopLoss >= got.Close {
		t.Fatalf("buy stop loss should be below close: %+v", got)
	}
	if len(got.Votes) != 7 {
		t.Fatalf("want 7 indicator votes, got %d", len(got.Votes))
	}
}

func TestResonanceDowntrend(t *testing.T) {
	got := Resonance(testPoints(120, 20, -0.1))
	if got == nil || !got.Ready {
		t.Fatalf("120 bars should produce a ready signal: %+v", got)
	}
	if got.Direction != "sell" {
		t.Fatalf("downtrend direction = %q, want sell", got.Direction)
	}
	if got.Score >= 0 {
		t.Fatalf("downtrend score should be negative: %+v", got)
	}
	if got.StopLoss <= got.Close {
		t.Fatalf("sell stop loss should be above close: %+v", got)
	}
}

func TestScreenUptrend(t *testing.T) {
	got := Screen(testPoints(120, 10, 0.1), "600000", "浦发银行")
	if got == nil {
		t.Fatal("expected a screen snapshot for 120 bars")
	}
	if got.Code != "600000" || got.TradeDate != "2026-04-30" {
		t.Fatalf("unexpected identity: %+v", got)
	}
	if got.Kind == "" {
		t.Fatalf("kind should be set: %+v", got)
	}
	if got.Close <= 0 || got.Pos < 0 || got.Pos > 1 || got.ATRPct <= 0 {
		t.Fatalf("unexpected features: %+v", got)
	}
	if got.MA5Slope <= 0 || got.MA20Slope <= 0 {
		t.Fatalf("linear uptrend slopes should be positive: %+v", got)
	}
	if got.RankScore <= 0 {
		t.Fatalf("rank score should be positive: %+v", got)
	}
}

func TestScreenShortSeries(t *testing.T) {
	if got := Screen(testPoints(20, 10, 0.1), "000001", ""); got != nil {
		t.Fatalf("20 bars should not produce a snapshot: %+v", got)
	}
}
