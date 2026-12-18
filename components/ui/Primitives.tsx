"use client";
import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import type { Field } from "@/lib/types";
import { Icon } from "./Icon";
export function Empty({
  title = "No records yet",
  text = "Records will appear here when they are added.",
  icon = "Inbox",
}: {
  title?: string;
  text?: string;
  icon?: string;
}) {
  return (
    <div className="empty">
      <span className="empty-icon">
        <Icon name={icon} size={26} />
      </span>
      <strong>{title}</strong>
      <p>{text}</p>
    </div>
  );
}
export function Panel({
  title,
  icon,
  action,
  children,
  className = "",
}: {
  title: string;
  icon?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={"panel " + className}>
      <div className="panel-head">
        <h2>
          {icon && <Icon name={icon} />} {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}
export function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    d?.showModal();
    return () => d?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className="modal"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="modal-head">
        <h2>{title}</h2>
        <button
          className="icon-button"
          onClick={onClose}
          aria-label="Close dialog"
        >
          <Icon name="X" />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function FieldInput({
  field,
  value,
  onChange,
  options,
}: {
  field: Field;
  value: any;
  onChange: (value: string) => void;
  options?: { value: string; label: string; disabled?: boolean }[];
}) {
  const common = {
    id: field.key,
    name: field.key,
    value: value ?? "",
    required: field.required !== false,
    onChange: (e: any) => onChange(e.target.value),
  };
  return (
    <label
      className={"field " + (field.type === "textarea" ? "span-2" : "")}
      htmlFor={field.key}
    >
      <span>
        {field.label}
        {field.required !== false && <em> *</em>}
      </span>
      {field.type === "select" ? (
        <select {...common}>
          <option value="">Select {field.label.toLowerCase()}</option>
          {(
            options ||
            field.options?.map((v) => ({ value: v, label: v })) ||
            []
          ).map((o) => (
            <option
              key={o.value}
              value={o.value}
              disabled={"disabled" in o && o.disabled === true}
            >
              {o.label}
            </option>
          ))}
        </select>
      ) : field.type === "textarea" ? (
        <textarea {...common} rows={4} maxLength={5000} />
      ) : (
        <input
          {...common}
          type={field.type || "text"}
          min={field.min ?? (field.type === "number" ? 0 : undefined)}
          max={field.max}
          step={field.type === "number" ? "0.01" : undefined}
          maxLength={field.type === "password" ? 128 : 200}
          minLength={
            field.minLength ?? (field.type === "password" ? 8 : undefined)
          }
        />
      )}
    </label>
  );
}
export function Badge({
  children,
  kind = "",
}: {
  children: ReactNode;
  kind?: string;
}) {
  return <span className={"badge " + kind}>{children}</span>;
}
export function Loading() {
  return (
    <div className="loading">
      <Icon name="LoaderCircle" className="spin" />
      <span>Loading your college…</span>
    </div>
  );
}
