package service

import (
	"context"
	"io"
	"log/slog"
	"testing"
	"time"

	"github.com/eomecon/meerkat/internal/domain"
)

type fakeSyncRepo struct {
	bars    map[string][]domain.KlinePoint
	signals []domain.SignalSnapshot
	screens []domain.ScreenSnapshot
}

func (f *fakeSyncRepo) EnsureSchema(context.Context) error { return nil }

func (f *fakeSyncRepo) UpsertStocks(context.Context, []domain.Stock) error { return nil }

func (f *fakeSyncRepo) UpsertClassifications(context.Context, []domain.Stock) error { return nil }

func (f *fakeSyncRepo) LoadStates(context.Context) (map[string]domain.SyncState, error) {
	return map[string]domain.SyncState{}, nil
}

func (f *fakeSyncRepo) LastTradeDate(context.Context, string) (string, error) { return "", nil }

func (f *fakeSyncRepo) UpsertBars(context.Context, string, []domain.KlineRow, domain.SyncState) error {
	return nil
}

func (f *fakeSyncRepo) SaveState(context.Context, domain.SyncState) error { return nil }

func (f *fakeSyncRepo) LoadSignalBars(context.Context, int) (map[string][]domain.KlinePoint, error) {
	return f.bars, nil
}

func (f *fakeSyncRepo) UpsertSignals(_ context.Context, items []domain.SignalSnapshot) error {
	f.signals = append(f.signals, items...)
	return nil
}

func (f *fakeSyncRepo) LoadStockNames(context.Context) (map[string]string, error) {
	return map[string]string{}, nil
}

func (f *fakeSyncRepo) UpsertScreens(_ context.Context, items []domain.ScreenSnapshot) error {
	f.screens = append(f.screens, items...)
	return nil
}

func (f *fakeSyncRepo) ReplaceBillboards(context.Context, domain.BillboardDay) error { return nil }

func signalPoints(n int, start, step float64) []domain.KlinePoint {
	day := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	points := make([]domain.KlinePoint, 0, n)
	for i := 0; i < n; i++ {
		closePrice := start + float64(i)*step
		points = append(points, domain.KlinePoint{
			Date:   day.AddDate(0, 0, i).Format("2006-01-02"),
			Open:   closePrice - 0.05,
			High:   closePrice + 0.2,
			Low:    closePrice - 0.2,
			Close:  closePrice,
			Volume: 1000,
		})
	}
	return points
}

func TestRefreshSignals(t *testing.T) {
	repo := &fakeSyncRepo{bars: map[string][]domain.KlinePoint{
		"600000": signalPoints(120, 10, 0.1),
		"000001": signalPoints(20, 10, 0.1),
	}}
	syncSvc := NewSync(repo, nil, slog.New(slog.NewTextHandler(io.Discard, nil)), time.UTC)

	signals, screens := syncSvc.refreshDerived(context.Background())
	if signals != 2 {
		t.Fatalf("refreshDerived signals = %d, want 2", signals)
	}
	if screens != 1 {
		t.Fatalf("refreshDerived screens = %d, want 1", screens)
	}
	if len(repo.signals) != 2 {
		t.Fatalf("upserted %d signals, want 2", len(repo.signals))
	}
	if len(repo.screens) != 1 || repo.screens[0].Code != "600000" {
		t.Fatalf("unexpected screens: %+v", repo.screens)
	}

	byCode := make(map[string]domain.SignalSnapshot, len(repo.signals))
	for _, item := range repo.signals {
		byCode[item.Code] = item
	}
	ready, ok := byCode["600000"]
	if !ok {
		t.Fatal("missing 600000 signal")
	}
	if !ready.Ready || ready.Direction != "buy" || ready.Score <= 0 {
		t.Fatalf("unexpected ready signal: %+v", ready)
	}
	if ready.TradeDate != "2026-04-30" || ready.StopLoss >= ready.Close {
		t.Fatalf("unexpected ready signal details: %+v", ready)
	}

	warmup, ok := byCode["000001"]
	if !ok {
		t.Fatal("missing 000001 signal")
	}
	if warmup.Ready || warmup.Direction != "neutral" {
		t.Fatalf("unexpected warm-up signal: %+v", warmup)
	}
}

func TestRefreshSignalsEmpty(t *testing.T) {
	repo := &fakeSyncRepo{}
	syncSvc := NewSync(repo, nil, slog.New(slog.NewTextHandler(io.Discard, nil)), time.UTC)
	signals, screens := syncSvc.refreshDerived(context.Background())
	if signals != 0 || screens != 0 {
		t.Fatalf("refreshDerived = (%d, %d), want (0, 0)", signals, screens)
	}
	if len(repo.signals) != 0 || len(repo.screens) != 0 {
		t.Fatalf("upserted %d signals / %d screens, want 0", len(repo.signals), len(repo.screens))
	}
}
