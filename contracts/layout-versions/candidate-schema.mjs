// A proposed additive schema overlay; the historical schema, VERSION and goldens remain untouched.
// A review may publish this as a new contract version only after both renderers pass the migration gates.
export function candidateSchema(base) {
  const s=structuredClone(base), style=s.$defs.Style;
  style.properties.variant={enum:['a','b']};
  style.properties.layoutVersion={enum:['native-legacy','web-legacy','ats-v2','ats-v3','choice-required']};
  style.properties.photoSizeMm={type:'number',minimum:14,maximum:40};
  style.properties.photoShape={enum:['square','round','circle','rounded','default']};
  style.properties.fitTarget={enum:[1,2,9]};
  style.allOf=[
    {if:{required:['layoutVersion'],properties:{layoutVersion:{enum:['ats-v2','ats-v3']}}},then:{required:['variant']}},
    {if:{required:['layoutVersion'],properties:{layoutVersion:{const:'native-legacy'}}},then:{properties:{variant:{const:'a'}}}}
  ];
  return s;
}
