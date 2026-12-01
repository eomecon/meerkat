package service

import (
	"context"
	"testing"
	"time"

	"github.com/eomecon/meerkat/internal/domain"
)

type fakeMarketRepo struct {
	series  domain.KlineSeries
	gotDays int
}

func (f *fakeMarketRepo) Overview(context.Context, domain.MarketFilter) (domain.Overview, error) {
	return domain.Overview{}, nil
}

func (f *fakeMarketRepo) ListStocks(context.Context, string, int, int, domain.MarketFilter) (domain.StockPage, error) {
	return domain.StockPage{}, nil
}

func (f *fakeMarketRepo) Kline(_ context.Context, _ string, days int) (domain.KlineSeries, error) {
	f.gotDays = days
	return f.series, nil
}

func (f *fakeMarketRepo) Screen(context.Context, string, bool, int, domain.MarketFilter) (domain.ScreenPage, error) {
	return domain.ScreenPage{}, nil
}

func (f *fakeMarketRepo) FirstBoard(context.Context, string, int, domain.MarketFilter) (domain.FirstBoardPage, error) {
	return domain.FirstBoardPage{}, nil
}

func (f *fakeMarketRepo) TurnWatch(context.Context, string, int, domain.MarketFilter) (domain.TurnWatchPage, error) {
	return domain.TurnWatchPage{}, nil
}

func (f *fakeMarketRepo) Billboard(context.Context, bool, domain.MarketFilter) (domain.BillboardPage, error) {
	return domain.BillboardPage{}, nil
}

func TestMarketKlineSignalWindow(t *testing.T) {
	day := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	items := make([]domain.KlinePoint, 0, 130)
	for i := 0; i < 130; i++ {
		close := 10 + float64(i)*0.1
		items = append(items, domain.KlinePoint{
			Date:   day.AddDate(0, 0, i).Format("2006-01-02"),
			Open:   close - 0.05,
			High:   close + 0.2,
			Low:    close - 0.2,
			Close:  close,
			Volume: 1000,
		})
	}

	repo := &fakeMarketRepo{series: domain.KlineSeries{Items: items}}
	market := NewMarket(repo)

	got, err := market.Kline(context.Background(), "600000", 20)
	if err != nil {
		t.Fatalf("Kline() error: %v", err)
	}
	if repo.gotDays != 120 {
		t.Fatalf("repository should fetch at least 120 bars, got %d", repo.gotDays)
	}
	if len(got.Items) != 20 {
		t.Fatalf("want 20 chart bars, got %d", len(got.Items))
	}
	if got.Items[0].Date != items[110].Date {
		t.Fatalf("chart window should end at the latest bar, got %s", got.Items[0].Date)
	}
	if got.Signal == nil || !got.Signal.Ready {
		t.Fatalf("expected a ready signal based on 120 bars: %+v", got.Signal)
	}
}
