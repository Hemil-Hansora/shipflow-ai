'use client';

import { Button, Input } from '@shipflow/ui';
import { Plus, X } from 'lucide-react';

/** Editable string list used across the PRD editor sections. */
export function ListEditor({
  label,
  values,
  onChange,
  placeholder,
}: {
  label: string;
  values: string[];
  onChange: (values: string[]) => void;
  placeholder?: string;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium">{label}</p>
        <Button type="button" size="sm" variant="ghost" onClick={() => onChange([...values, ''])}>
          <Plus className="size-3.5" /> Add
        </Button>
      </div>
      {values.length === 0 && (
        <p className="text-muted-foreground text-xs">Nothing captured yet.</p>
      )}
      <div className="space-y-2">
        {values.map((value, index) => (
          <div key={`${label}-${index}`} className="flex items-center gap-2">
            <Input
              value={value}
              placeholder={placeholder}
              onChange={(event) => {
                const next = [...values];
                next[index] = event.target.value;
                onChange(next);
              }}
            />
            <Button
              type="button"
              size="icon"
              variant="ghost"
              onClick={() => onChange(values.filter((_, i) => i !== index))}
            >
              <X className="size-4" />
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
}
