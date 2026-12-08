import { Money } from '@finanzas/domain';
import { useEffect, useMemo, useRef, useState } from 'react';
import { formatDate } from '../dates';
import type { ApiTransaction } from '../types';

export type SortDirection = 'ascending' | 'descending';
export interface TransactionSort {
  key: 'date' | 'amount';
  direction: SortDirection;
}

const DEFAULT_SORT: TransactionSort = { key: 'date', direction: 'descending' };

export interface TransactionListProps {
  transactions: ApiTransaction[];
  categoryNames: Map<number, string>;
  onEdit: (tx: ApiTransaction) => void;
  onDelete: (tx: ApiTransaction) => void;
  confirmingId: number | null;
  onConfirmDelete: () => void;
  onCancelDelete: () => void;
  sortResetKey: string;
}

function formatAmount(tx: ApiTransaction): string {
  const value = tx.amountMinor / 100;
  return new Intl.NumberFormat('es-AR', { style: 'currency', currency: tx.currency }).format(value);
}

/** FX-at-entry in es-AR number format, e.g. 1.345,5 (W1: rate is captured at entry). */
function formatRate(rate: number): string {
  return new Intl.NumberFormat('es-AR').format(rate);
}

function arsMagnitude(tx: ApiTransaction): number {
  return Math.abs(new Money({ amountMinor: tx.amountMinor, currency: tx.currency, rate: tx.rate }).toArsMinor());
}

function compareTieBreakers(a: ApiTransaction, b: ApiTransaction): number {
  return a.date.localeCompare(b.date) || a.id - b.id;
}

/** Expense/income table for the current period with per-row edit/delete actions. */
export default function TransactionList({
  transactions,
  categoryNames,
  onEdit,
  onDelete,
  confirmingId,
  onConfirmDelete,
  onCancelDelete,
  sortResetKey,
}: TransactionListProps): JSX.Element {
  const [sort, setSort] = useState<TransactionSort>(DEFAULT_SORT);
  const [busy, setBusy] = useState(false);
  const confirmRef = useRef<HTMLButtonElement | null>(null);
  // Rows' Editar buttons by id: when a confirmation opens, the row is replaced
  // by the full-width confirming strip and the Editar button unmounts, so the
  // pending row id is stored at Borrar-click time and focus is restored to the
  // re-mounted button after the prompt closes (P2/P3 #1, #115).
  const editButtonRefs = useRef(new Map<number, HTMLButtonElement | null>());
  const pendingRestoreIdRef = useRef<number | null>(null);

  useEffect(() => {
    setSort(DEFAULT_SORT);
  }, [sortResetKey]);

  const visibleTransactions = useMemo(() => {
    return [...transactions].sort((a, b) => {
      if (sort.key === 'date') {
        const dateComparison = compareTieBreakers(a, b);
        return sort.direction === 'ascending' ? dateComparison : -dateComparison;
      }
      const amountComparison = arsMagnitude(a) - arsMagnitude(b);
      if (amountComparison !== 0) return sort.direction === 'ascending' ? amountComparison : -amountComparison;
      return compareTieBreakers(a, b);
    });
  }, [sort, transactions]);

  // Focus choreography (P3 #1): focus moves to the confirm Borrar when the
  // prompt opens; when it closes, the row re-renders and focus returns to the
  // re-mounted Editar button of the row that opened the prompt.
  useEffect(() => {
    if (confirmingId !== null) {
      confirmRef.current?.focus();
      return;
    }
    const pendingId = pendingRestoreIdRef.current;
    if (pendingId !== null) {
      pendingRestoreIdRef.current = null;
      editButtonRefs.current.get(pendingId)?.focus();
    }
  }, [confirmingId]);

  async function handleConfirm(): Promise<void> {
    setBusy(true);
    try {
      await onConfirmDelete();
    } finally {
      setBusy(false);
    }
  }

  function handleDeleteClick(tx: ApiTransaction): void {
    // The row becomes the confirming strip on re-render, unmounting its Editar
    // button; remember the row so focus can be restored after cancel.
    pendingRestoreIdRef.current = tx.id;
    onDelete(tx);
  }

  function handleCancel(): void {
    // The parent clears confirmingId; the row re-renders and the focus effect
    // restores focus to the re-mounted Editar button.
    onCancelDelete();
  }

  const amountSort: SortDirection | 'none' = sort.key === 'amount' ? sort.direction : 'none';
  const dateSort: SortDirection | 'none' = sort.key === 'date' ? sort.direction : 'none';
  const nextAmountSort: SortDirection = amountSort === 'ascending' ? 'descending' : 'ascending';
  const nextSortLabel = nextAmountSort === 'ascending' ? 'menor a mayor' : 'mayor a menor';
  const sortDirectionLabel = amountSort === 'ascending' ? 'menor a mayor' : 'mayor a menor';
  // Clicking Fecha from any other sort returns to the default (most recent first).
  const nextDateSort: SortDirection = dateSort === 'descending' ? 'ascending' : 'descending';
  const nextDateLabel = nextDateSort === 'ascending' ? 'más antigua primero' : 'más reciente primero';
  const sortControls = amountSort !== 'none' && (
    <div className="transaction-sort-controls" aria-live="polite">
      <span className="sort-hint">
        Ordenado por equivalente ARS al tipo de cambio registrado ({sortDirectionLabel})
      </span>
      <button type="button" className="link sort-reset" onClick={() => setSort(DEFAULT_SORT)}>
        Restablecer orden
      </button>
    </div>
  );

  if (transactions.length === 0) {
    return (
      <>
        {sortControls}
        <div className="empty">Aún no hay transacciones en este período.</div>
      </>
    );
  }

  return (
    <>
      {sortControls}
      <table className="data" data-testid="transaction-list">
        <thead>
          <tr>
            <th aria-sort={dateSort}>
              <button
                type="button"
                className="sort-button"
                onClick={() => setSort({ key: 'date', direction: nextDateSort })}
                aria-label={`Ordenar por fecha: ${nextDateLabel}`}
              >
                Fecha{' '}
                <span className="sort-indicator" aria-hidden="true">
                  {dateSort === 'none' ? '↕' : dateSort === 'ascending' ? '↑' : '↓'}
                </span>
              </button>
            </th>
            <th>Concepto</th>
            <th>Categoría</th>
            <th>Tipo</th>
            <th aria-sort={amountSort}>
              <button
                type="button"
                className="sort-button"
                onClick={() => setSort({ key: 'amount', direction: nextAmountSort })}
                aria-label={`Ordenar por equivalente ARS al tipo de cambio registrado: ${nextSortLabel}`}
              >
                Monto{' '}
                <span className="sort-indicator" aria-hidden="true">
                  {amountSort === 'none' ? '↕' : amountSort === 'ascending' ? '↑' : '↓'}
                </span>
              </button>
            </th>
            <th>Tipo de cambio</th>
            <th>Acciones</th>
          </tr>
        </thead>
        <tbody>
          {visibleTransactions.map((tx) => {
            if (confirmingId === tx.id) {
              // The confirmation takes over the whole row (#115): a single
              // full-width cell instead of cramming the prompt into the
              // narrow (sticky on mobile) actions cell.
              return (
                <tr key={tx.id} className="confirming-row">
                  <td colSpan={7}>
                    <span className="confirm-prompt" role="alert">
                      <span className="confirm-question">¿Borrar la transacción?</span>
                      <span className="confirm-note">Se eliminará de presupuestos y resúmenes.</span>
                      <button
                        type="button"
                        className="danger"
                        ref={confirmRef}
                        onClick={handleConfirm}
                        disabled={busy}
                      >
                        Borrar
                      </button>
                      <button type="button" className="link muted" onClick={handleCancel} disabled={busy}>
                        Cancelar
                      </button>
                    </span>
                  </td>
                </tr>
              );
            }
            return (
            <tr key={tx.id}>
              <td>{formatDate(tx.date)}</td>
              <td>{tx.note || '—'}</td>
              <td>{categoryNames.get(tx.categoryId) ?? `#${tx.categoryId}`}</td>
              <td className="tx-direction">{tx.direction === 'income' ? 'Ingreso' : 'Gasto'}</td>
              <td>
                <span className="row-amount">
                  {tx.direction === 'income' ? '+' : '−'}
                  {formatAmount(tx)}
                </span>
              </td>
              <td className="rate-cell">{tx.currency === 'USD' ? formatRate(tx.rate) : '—'}</td>
              <td className="row-actions actions-cell">
                <button
                  type="button"
                  className="link muted"
                  ref={(el) => {
                    editButtonRefs.current.set(tx.id, el);
                  }}
                  onClick={() => onEdit(tx)}
                  disabled={busy}
                >
                  Editar
                </button>
                <button
                  type="button"
                  className="danger"
                  onClick={() => handleDeleteClick(tx)}
                  disabled={busy}
                >
                  Borrar
                </button>
              </td>
            </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}
