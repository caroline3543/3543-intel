import './planAttribution.css';

const utc = new Intl.DateTimeFormat('en-GB', {dateStyle:'medium',timeStyle:'short',timeZone:'UTC'});

function RecordedAttribution({label,person,value}) {
  const time=Date.parse(value);
  const details=[person?.username&&person.username!==person.name?person.username:null,person?.alliance].filter(Boolean);
  return <div>
    <dt>{label}</dt>
    <dd>
      <strong>{person?.name||person?.username||'Not recorded'}</strong>
      {details.length>0&&<span>{details.join(' · ')}</span>}
      {Number.isFinite(time)&&<time dateTime={new Date(time).toISOString()}>{utc.format(time)} UTC</time>}
    </dd>
  </div>;
}

export function PlanAttribution({attribution,pending,cached}) {
  return <div className="plan-attribution">
    <p>Organiser names are self-reported through shared leader access.</p>
    <dl>
      <RecordedAttribution label="Created by" person={attribution?.createdBy} value={attribution?.createdAt}/>
      <RecordedAttribution label="Last recorded edit" person={attribution?.lastEditedBy} value={attribution?.lastEditedAt}/>
    </dl>
    {pending&&<p role="status" data-tone="pending">Plan changes are waiting for shared confirmation.</p>}
    {!pending&&cached&&<p role="status">Showing attribution from the last confirmed shared copy.</p>}
  </div>;
}
