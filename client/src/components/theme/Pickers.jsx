// One date box and one time box for the whole website, so every page
// looks the same. Both use plain text values:
//   DateField: "YYYY-MM-DD"   TimeField: "HH:mm"   TimeRangeField: ["HH:mm", "HH:mm"]
// They work alone (value + onChange) and inside an antd Form.Item.
import React, { useEffect, useState } from "react";
import { DatePicker, Input, Popover } from "antd";
import dayjs from "dayjs";

// ---------- Date ----------

// The calendar from the "Book a visit" page.
// minDate / maxDate: "YYYY-MM-DD", the first and last day that can be picked.
export const DateField = ({ value, onChange, minDate, maxDate, placeholder = "Select date", id, style, ...rest }) => (
  <DatePicker
    id={id}
    size="large"
    format="DD-MM-YYYY"
    placeholder={placeholder}
    style={{ width: "100%", ...style }}
    value={value ? dayjs(value, "YYYY-MM-DD") : null}
    onChange={(d) => onChange?.(d ? d.format("YYYY-MM-DD") : null)}
    disabledDate={(d) => {
      const day = d.format("YYYY-MM-DD");
      return (minDate && day < minDate) || (maxDate && day > maxDate);
    }}
    suffixIcon={<i className="ri-calendar-line"></i>}
    {...rest}
  />
);

// ---------- Time ----------

const pad = (n) => String(n).padStart(2, "0");
const HOURS = Array.from({ length: 24 }, (_, h) => pad(h));
const MINUTES = Array.from({ length: 12 }, (_, i) => pad(i * 5));

// Reads what was typed: "13:20", "1:20", "1320" or "920". Returns "HH:mm" or null.
export const readTime = (text) => {
  const m = String(text ?? "").trim().match(/^(\d{1,2}):?(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? `${pad(h)}:${pad(min)}` : null;
};

// A time box. Type any time (like 13:20), or click: pick the hour, then the
// minutes (every 5). The pop-up has the same look as the calendar.
// isDisabled(time): optional, true for a time that cannot be picked.
// It must be "everything up to some time" (like "not before 09:00").
export const TimeField = ({ value, onChange, isDisabled, placeholder = "Select time", id, style, "aria-label": ariaLabel }) => {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(value ?? "");
  const [hour, setHour] = useState(value ? value.slice(0, 2) : null);

  // Follow the value when it changes from outside.
  useEffect(() => {
    setText(value ?? "");
    if (value) setHour(value.slice(0, 2));
  }, [value]);

  const blocked = (time) => !!isDisabled?.(time);

  // Saves a typed time, or puts the old one back if it cannot be read.
  const commitText = () => {
    if (text.trim() === "") {
      if (value) onChange?.(null);
      return;
    }
    const time = readTime(text);
    if (time && !blocked(time)) {
      onChange?.(time);
      setText(time);
    } else {
      setText(value ?? "");
    }
  };

  const pickHour = (h) => {
    setHour(h);
    // Keep the minutes already chosen, if that time is allowed.
    const keep = value ? `${h}:${value.slice(3)}` : null;
    if (keep && !blocked(keep)) onChange?.(keep);
  };

  const pickMinute = (m) => {
    onChange?.(`${hour}:${m}`);
    setOpen(false);
  };

  const panel = (
    <div className="sh-time-panel" role="dialog" aria-label="Pick a time">
      <div className="sh-time-label">Hour</div>
      <div className="sh-time-grid sh-time-hours">
        {HOURS.map((h) => (
          <button
            type="button"
            key={h}
            className={`sh-time-chip${h === hour ? " is-on" : ""}`}
            // The whole hour is blocked when its last minute is.
            disabled={blocked(`${h}:59`)}
            aria-pressed={h === hour}
            onClick={() => pickHour(h)}
          >
            {h}
          </button>
        ))}
      </div>
      <div className="sh-time-label">Minutes</div>
      <div className="sh-time-grid sh-time-minutes">
        {MINUTES.map((m) => {
          const time = hour ? `${hour}:${m}` : null;
          return (
            <button
              type="button"
              key={m}
              className={`sh-time-chip${time && time === value ? " is-on" : ""}`}
              disabled={!hour || blocked(time)}
              aria-pressed={time === value}
              onClick={() => pickMinute(m)}
            >
              :{m}
            </button>
          );
        })}
      </div>
      <div className="sh-time-hint">Or type any time, like 13:20.</div>
    </div>
  );

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (!next) commitText();
        setOpen(next);
      }}
      trigger="click"
      // Opens to the left: the time box is often on the right of the page.
      placement="bottomRight"
      arrow={false}
      content={panel}
      overlayClassName="sh-time-pop"
    >
      <Input
        id={id}
        size="large"
        value={text}
        placeholder={placeholder}
        aria-label={ariaLabel}
        inputMode="numeric"
        maxLength={5}
        className="sh-time-input"
        style={{ width: "100%", ...style }}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => !open && commitText()}
        onKeyDown={(e) => {
          // Enter saves the time. It must not send the whole form.
          if (e.key === "Enter") {
            e.preventDefault();
            commitText();
            setOpen(false);
          }
        }}
        suffix={<i className="ri-time-line" style={{ color: "rgba(0,0,0,0.25)" }}></i>}
      />
    </Popover>
  );
};

// Working hours: "From" and "To". "To" must be after "From".
export const TimeRangeField = ({ value, onChange, id }) => {
  const [from, to] = Array.isArray(value) ? value : [];
  return (
    <div className="sh-time-range">
      <TimeField id={id} aria-label="From" placeholder="From" value={from} onChange={(t) => onChange?.([t, to && t && to > t ? to : undefined])} />
      <i className="ri-arrow-right-line" aria-hidden="true"></i>
      <TimeField
        id={id ? `${id}-end` : undefined}
        aria-label="To"
        placeholder="To"
        value={to}
        isDisabled={(t) => !!from && t <= from}
        onChange={(t) => onChange?.([from, t])}
      />
    </div>
  );
};

// A Form.Item rule for TimeRangeField: both times, "To" after "From".
export const workingHoursRule = {
  validator: (_, value) => {
    const [from, to] = Array.isArray(value) ? value : [];
    if (!from || !to) return Promise.reject(new Error("Please pick both times!"));
    if (to <= from) return Promise.reject(new Error("The end time must be after the start time!"));
    return Promise.resolve();
  },
};
