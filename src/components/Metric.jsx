import React from 'react';

export default function Metric({ icon: Icon, label, value, suffix, detail, color }) {
  return (
    <div className={`metric-card metric-${color}`}>
      <div className="metric-main">
        <span>{label}</span>
        <div className={`metric-icon metric-icon-${color}`}>
          <Icon size={19} />
        </div>
      </div>
      <div className="metric-value">
        <strong>{value}</strong>
        {suffix && <span>{suffix}</span>}
      </div>
      <p>{detail}</p>
    </div>
  );
}
