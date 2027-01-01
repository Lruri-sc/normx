package runtime

import (
	"context"
	"errors"
	"fmt"
	"math/rand/v2"
	"net/http"
	"slices"
	"sort"
	"time"

	"github.com/mhsanaei/3x-ui/v3/internal/database"
	"github.com/mhsanaei/3x-ui/v3/internal/database/model"
	"github.com/mhsanaei/3x-ui/v3/internal/util/wirecodec"
)

type inboundReconcileAttemptKey struct{}

// ErrInboundReconcileCoolingDown keeps the desired revision dirty without
// logging the same rejection on ticks that did not make an attempt.
var ErrInboundReconcileCoolingDown = errors.New("inbound config retry is cooling down")

type inboundReconcileRetry struct {
	fingerprint string
	inboundID   int
	attempt     int
	next        time.Time
	// refused are the fallbacks the node does not take: the rest is worth a push without them meanwhile.
	refused wirecodec.RefusedFallbacks
}

// fallbackCoolingDown is an ErrInboundReconcileCoolingDown that still tells which fallbacks were refused.
type fallbackCoolingDown struct{ refused wirecodec.RefusedFallbacks }

func (fallbackCoolingDown) Error() string { return ErrInboundReconcileCoolingDown.Error() }

func (fallbackCoolingDown) Is(target error) bool { return target == ErrInboundReconcileCoolingDown }

func (e fallbackCoolingDown) Unwrap() error { return e.refused }

func (retry inboundReconcileRetry) coolingDown() error {
	if len(retry.refused) > 0 {
		return fallbackCoolingDown{retry.refused}
	}
	return ErrInboundReconcileCoolingDown
}

func (retry inboundReconcileRetry) samePayload(other inboundReconcileRetry) bool {
	return retry.fingerprint == other.fingerprint && retry.inboundID == other.inboundID
}

// dropInboundRetries runs with mu held.
func (r *Remote) dropInboundRetries(tag string, drop func(inboundReconcileRetry) bool) {
	kept := slices.DeleteFunc(r.inboundRetries[tag], drop)
	if len(kept) == 0 {
		delete(r.inboundRetries, tag)
		return
	}
	r.inboundRetries[tag] = kept
}

func (r *Remote) reconcileInboundAt(ctx context.Context, ib *model.Inbound, existsOnNode bool, now func() time.Time) (bool, error) {
	if err := ctx.Err(); err != nil {
		return false, err
	}
	generation := database.ConnectionGeneration()
	fp := wireFingerprint(wireInbound(ib, r.node.Id))
	r.mu.Lock()
	r.resetInboundRetriesForGeneration(generation)
	identity := r.snapshotEpochs.identity
	previous, pushed := r.pushedFP[ib.Tag]
	retry := inboundReconcileRetry{fingerprint: fp, inboundID: ib.Id}
	if i := slices.IndexFunc(r.inboundRetries[ib.Tag], retry.samePayload); i >= 0 {
		retry = r.inboundRetries[ib.Tag][i]
	}
	r.mu.Unlock()
	if existsOnNode && pushed && previous.fingerprint == fp && previous.inboundID == ib.Id {
		return false, nil
	}
	if now().Before(retry.next) {
		return false, retry.coolingDown()
	}
	var attempted bool
	requestCtx := context.WithValue(ctx, inboundReconcileAttemptKey{}, &attempted)
	var err error
	if existsOnNode {
		err = r.UpdateInbound(requestCtx, ib, ib)
	} else {
		r.forgetInbound(ib.Tag, false)
		err = r.AddInbound(requestCtx, ib)
	}
	if err == nil {
		return true, nil
	}
	if ctxErr := ctx.Err(); ctxErr != nil && (!attempted || !errors.Is(ctxErr, context.DeadlineExceeded)) {
		return false, ctxErr
	}
	if generation != database.ConnectionGeneration() {
		return false, context.Canceled
	}

	base := 5 * time.Second
	var statusErr *remoteHTTPError
	var rejection wirecodec.InboundConfigRejection
	var sizeError *InboundConfigTooLargeError
	switch {
	case errors.As(err, &sizeError):
		base = 15 * time.Second
	case errors.As(err, &rejection) && rejection != wirecodec.InboundApplyFailed:
		base = 15 * time.Second
	case errors.As(err, &statusErr):
		switch statusErr.code {
		case http.StatusBadRequest, http.StatusRequestEntityTooLarge, http.StatusUnsupportedMediaType:
			base = 15 * time.Second
		}
	}
	retry.attempt = min(retry.attempt+1, 30)
	retry.next = now().Add(min(base<<min(retry.attempt-1, 4), time.Minute) + rand.N(2*time.Second))
	retry.refused, _ = errors.AsType[wirecodec.RefusedFallbacks](err)
	r.mu.Lock()
	if r.inboundRetryGeneration != generation || r.snapshotEpochs.identity != identity {
		r.mu.Unlock()
		return false, context.Canceled
	}
	if r.inboundRetries == nil {
		r.inboundRetries = make(map[string][]inboundReconcileRetry)
	}
	// Two at most: the inbound with all of its fallbacks, and without those the node refused.
	refusals := append(slices.DeleteFunc(r.inboundRetries[ib.Tag], retry.samePayload), retry)
	r.inboundRetries[ib.Tag] = refusals[max(0, len(refusals)-2):]
	r.mu.Unlock()
	return false, fmt.Errorf("revision %.12s attempt %d, next retry %s: %w", fp, retry.attempt, retry.next.UTC().Format(time.RFC3339), err)
}

// BeginInboundReconcile prunes retries to the current desired roster, so memory
// is bounded by persisted inbounds and no rejected revision loses its delay to
// cache pressure. The ordered roster is also used to resume a budgeted sweep.
func (r *Remote) BeginInboundReconcile(inbounds []*model.Inbound) (int, func(int)) {
	live := make(map[string]int, len(inbounds))
	for _, ib := range inbounds {
		live[ib.Tag] = ib.Id
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	r.resetInboundRetriesForGeneration(database.ConnectionGeneration())
	for tag := range r.inboundRetries {
		id, exists := live[tag]
		r.dropInboundRetries(tag, func(retry inboundReconcileRetry) bool { return !exists || id != retry.inboundID })
	}
	index := sort.Search(len(inbounds), func(i int) bool { return inbounds[i].Id >= r.nextInboundReconcileID })
	if index == len(inbounds) {
		index = 0
	}
	generation, identity := r.inboundRetryGeneration, r.snapshotEpochs.identity
	return index, func(id int) {
		r.mu.Lock()
		defer r.mu.Unlock()
		if generation == database.ConnectionGeneration() && identity == r.snapshotEpochs.identity {
			r.nextInboundReconcileID = id
		}
	}
}

func (r *Remote) resetInboundRetriesForGeneration(generation uint64) {
	if r.inboundRetryGeneration != generation {
		r.inboundRetryGeneration = generation
		clear(r.inboundRetries)
		clear(r.pushedFP)
		r.nextInboundReconcileID = 0
	}
}
