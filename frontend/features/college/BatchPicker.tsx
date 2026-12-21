"use client";
import { useState } from "react";
import type { SchoolData } from "@/lib/types";
import { batchOptions } from "@/lib/college";

export function BatchPicker({
  data,
  name,
  label,
  value,
  onChange,
  includeInactive = false,
}: {
  data: SchoolData;
  name: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  includeInactive?: boolean;
}) {
  const programmes = data.records.filter((r) => r.kind === "programmes");
  const cohorts = data.records.filter((r) => r.kind === "cohorts");
  const selected = cohorts.find((r) => r.data.name === value);
  const [department, setDepartment] = useState(() =>
    String(
      programmes.find((p) => p.id === selected?.data.programmeId)?.data
        .departmentId || "",
    ),
  );
  const choices = batchOptions(data).filter((batch) => {
    const cohort = cohorts.find((c) => c.data.name === batch);
    const programme = programmes.find((p) => p.id === cohort?.data.programmeId);
    const activeDepartment =
      !programme?.data.departmentId ||
      data.departments?.some(
        (d) =>
          d.id === programme.data.departmentId &&
          d.active &&
          d.type === "Academic",
      );
    return (
      (batch === value ||
        includeInactive ||
        !cohort ||
        (cohort.data.status === "Active" &&
          programme?.data.status === "Active" &&
          activeDepartment)) &&
      (!department || programme?.data.departmentId === department)
    );
  });
  const groups = [
    ...programmes.map((p) => ({
      name: String(p.data.name),
      values: choices.filter((v) =>
        cohorts.some((c) => c.data.name === v && c.data.programmeId === p.id),
      ),
    })),
    {
      name: "Other configured batches",
      values: choices.filter(
        (v) =>
          !cohorts.some(
            (c) =>
              c.data.name === v &&
              programmes.some((p) => p.id === c.data.programmeId),
          ),
      ),
    },
  ].filter((g) => g.values.length);
  return (
    <>
      {!!data.departments?.length && (
        <label className="field">
          <span>{label} · department filter</span>
          <select
            aria-label={`${label} department`}
            value={department}
            onChange={(e) => {
              setDepartment(e.target.value);
              onChange("");
            }}
          >
            <option value="">All departments</option>
            {data.departments
              .filter((d) => d.type === "Academic")
              .map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
          </select>
        </label>
      )}
      <label className="field" htmlFor={name}>
        <span>
          {label} <span className="required-mark">*</span>
        </span>
        <select
          id={name}
          name={name}
          value={value}
          required
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="">Select a semester batch</option>
          {groups.map((g) => (
            <optgroup key={g.name} label={g.name}>
              {g.values.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        {!choices.length && (
          <small>
            No matching batches. Select another department or configure a
            semester batch.
          </small>
        )}
      </label>
    </>
  );
}
