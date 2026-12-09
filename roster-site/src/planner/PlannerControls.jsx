export function PlannerChoice({selected,onClick,children,...props}) {
  return <button {...props} type="button" aria-pressed={selected} onClick={onClick}>{children}</button>;
}

export function PlannerSelectionCount({count,as:Tag='span',...props}) {
  return <Tag {...props} role="status">{count} selected</Tag>;
}

export function PlannerCopyText({value,label,className}) {
  if(!value)return null;
  return <textarea className={className} aria-label={label} readOnly value={value} onFocus={event=>event.target.select()}/>;
}

export function PlannerHeading({as:Heading='h2',title,subtitle,children,className,style,headingStyle}) {
  return <div className={className} style={style}>
    <div><Heading style={headingStyle}>{title}</Heading>{subtitle&&<small>{subtitle}</small>}</div>
    {children}
  </div>;
}
