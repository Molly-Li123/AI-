import { useId } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { ITEM_TYPES, SCENES, SEASONS, STYLES, type ItemType, type Scene, type Season, type Style } from '../../shared/options';
import type { OutfitFilters } from '../types';

type Props = { filters: OutfitFilters; onChange: (filters: OutfitFilters) => void; disabled: boolean };
type FieldProps<T extends string> = { label: string; hint: string; value: T | ''; options: readonly T[]; icon: string; onSelect: (v: T) => void; disabled: boolean };

function SelectField<T extends string>({ label, hint, value, options, icon, onSelect, disabled }: FieldProps<T>) {
  const id = useId();
  return (
    <label className="select-field" htmlFor={id}>
      <span className="field-label">{label}<span className="field-hint">{hint}</span></span>
      <span className={`select-control ${value ? 'has-value' : ''}`}>
        <span className="select-icon">{icon}</span>
        <select id={id} value={value} disabled={disabled} onChange={event => event.target.value && onSelect(event.target.value as T)}>
          <option value="" disabled>选择{label}</option>
          {options.map(option => <option key={option} value={option}>{option}</option>)}
        </select>
        {value ? <Check size={15} className="select-check" aria-hidden="true" /> : <ChevronDown size={15} className="select-chevron" aria-hidden="true" />}
      </span>
    </label>
  );
}

export default function FilterSelector({ filters, onChange, disabled }: Props) {
  const set = <K extends keyof OutfitFilters>(key: K, value: OutfitFilters[K]) => onChange({ ...filters, [key]: value });
  return (
    <div className="filter-list">
      <SelectField<ItemType> label="单品类型" hint="必选" icon="01" options={ITEM_TYPES} value={filters.itemType} disabled={disabled} onSelect={value => set('itemType', value)} />
      <SelectField<Style> label="穿搭风格" hint="必选" icon="02" options={STYLES} value={filters.style} disabled={disabled} onSelect={value => set('style', value)} />
      <SelectField<Scene> label="日常场景" hint="必选" icon="03" options={SCENES} value={filters.scene} disabled={disabled} onSelect={value => set('scene', value)} />
      <SelectField<Season> label="穿搭季节" hint="必选" icon="04" options={SEASONS} value={filters.season} disabled={disabled} onSelect={value => set('season', value)} />
    </div>
  );
}
