import { PERMISSION_DEFINITIONS, type PermissionKey, type PermissionMap } from "@/lib/rbac";

const CATEGORIES = [...new Set(PERMISSION_DEFINITIONS.map((p) => p.category))];

export function PermissionChecklist({
  value,
  onToggle,
}: {
  value: PermissionMap;
  onToggle: (key: PermissionKey) => void;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {CATEGORIES.map((category) => (
        <fieldset key={category} className="space-y-1.5">
          <legend className="mb-1 text-sm font-bold text-zinc-900">{category}</legend>
          {PERMISSION_DEFINITIONS.filter((p) => p.category === category).map((permission) => (
            <label key={permission.key} title={permission.description} className="flex cursor-pointer items-center gap-2 text-sm text-zinc-700">
              <input
                type="checkbox"
                checked={!!value[permission.key]}
                onChange={() => onToggle(permission.key)}
                className="h-4 w-4 accent-amber-600"
              />
              {permission.label}
            </label>
          ))}
        </fieldset>
      ))}
    </div>
  );
}
