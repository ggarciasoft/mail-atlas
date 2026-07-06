import type { OfferFilters, OfferStatus } from "../types";

type MultiSelectProps = {
  label: string;
  options: string[];
  selected: string[];
  onChange: (values: string[]) => void;
  formatOption?: (value: string) => string;
};

function MultiSelect({
  label,
  options,
  selected,
  onChange,
  formatOption = (value) => value,
}: MultiSelectProps) {
  function toggle(value: string) {
    if (selected.includes(value)) {
      onChange(selected.filter((item) => item !== value));
      return;
    }
    onChange([...selected, value]);
  }

  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium text-slate-700">{label}</legend>
      <div className="max-h-36 space-y-1 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2">
        {options.length === 0 ? (
          <p className="px-1 py-2 text-xs text-slate-400">No options</p>
        ) : (
          options.map((option) => (
            <label
              key={option}
              className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 text-sm hover:bg-slate-50"
            >
              <input
                type="checkbox"
                checked={selected.includes(option)}
                onChange={() => toggle(option)}
                className="rounded border-slate-300 text-sky-600 focus:ring-sky-500"
              />
              <span className="truncate">{formatOption(option)}</span>
            </label>
          ))
        )}
      </div>
    </fieldset>
  );
}

type FilterBarProps = {
  filters: OfferFilters;
  categories: string[];
  merchants: string[];
  discountTypes: string[];
  tags: string[];
  activeFilterCount: number;
  onChange: (filters: OfferFilters) => void;
  onClear: () => void;
};

const STATUS_OPTIONS: OfferStatus[] = ["active", "upcoming", "expired", "unknown"];

export default function FilterBar({
  filters,
  categories,
  merchants,
  discountTypes,
  tags,
  activeFilterCount,
  onChange,
  onClear,
}: FilterBarProps) {
  function patch(partial: Partial<OfferFilters>) {
    onChange({ ...filters, ...partial });
  }

  function toggleStatus(status: OfferStatus) {
    const next = filters.statuses.includes(status)
      ? filters.statuses.filter((item) => item !== status)
      : [...filters.statuses, status];
    patch({ statuses: next });
  }

  return (
    <aside className="space-y-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Filters</h2>
          <p className="text-xs text-slate-500">
            {activeFilterCount === 0
              ? "Showing all offers"
              : `${activeFilterCount} active filter${activeFilterCount === 1 ? "" : "s"}`}
          </p>
        </div>
        <button
          type="button"
          onClick={onClear}
          disabled={activeFilterCount === 0}
          className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Clear all
        </button>
      </div>

      <label className="block space-y-1.5">
        <span className="text-sm font-medium text-slate-700">Search</span>
        <input
          type="search"
          value={filters.search}
          onChange={(event) => patch({ search: event.target.value })}
          placeholder="Merchant, title, description…"
          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none ring-sky-500 focus:ring-2"
        />
      </label>

      <div className="space-y-2">
        <span className="text-sm font-medium text-slate-700">Status</span>
        <div className="flex flex-wrap gap-2">
          {STATUS_OPTIONS.map((status) => {
            const active = filters.statuses.includes(status);
            return (
              <button
                key={status}
                type="button"
                onClick={() => toggleStatus(status)}
                className={`rounded-full px-3 py-1 text-xs font-medium capitalize ring-1 transition ${
                  active
                    ? "bg-sky-600 text-white ring-sky-600"
                    : "bg-white text-slate-600 ring-slate-200 hover:bg-slate-50"
                }`}
              >
                {status}
              </button>
            );
          })}
        </div>
      </div>

      <MultiSelect
        label="Category"
        options={categories}
        selected={filters.categories}
        onChange={(values) => patch({ categories: values })}
        formatOption={(value) => value.replace(/_/g, " ")}
      />

      <MultiSelect
        label="Merchant"
        options={merchants}
        selected={filters.merchants}
        onChange={(values) => patch({ merchants: values })}
      />

      <MultiSelect
        label="Discount type"
        options={discountTypes}
        selected={filters.discountTypes}
        onChange={(values) => patch({ discountTypes: values })}
        formatOption={(value) => value.replace(/_/g, " ")}
      />

      <MultiSelect
        label="Tags"
        options={tags}
        selected={filters.tags}
        onChange={(values) => patch({ tags: values })}
      />

      <label className="block space-y-2">
        <div className="flex items-center justify-between text-sm">
          <span className="font-medium text-slate-700">Min confidence</span>
          <span className="tabular-nums text-slate-500">
            {Math.round(filters.minConfidence * 100)}%
          </span>
        </div>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={filters.minConfidence}
          onChange={(event) =>
            patch({ minConfidence: Number(event.target.value) })
          }
          className="w-full accent-sky-600"
        />
      </label>

      <label className="flex items-center gap-2 text-sm text-slate-700">
        <input
          type="checkbox"
          checked={filters.calendarRecommendedOnly}
          onChange={(event) =>
            patch({ calendarRecommendedOnly: event.target.checked })
          }
          className="rounded border-slate-300 text-sky-600 focus:ring-sky-500"
        />
        Calendar recommended only
      </label>
    </aside>
  );
}
