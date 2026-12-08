// A guide can mark a pair of tested viewpoints while the player's hints are visible.
(() => {
  const guides=new Map(MAP_DATA.lineups.filter(l=>l.sightline).map(l=>[l.id,l.sightline]));
  let current, markers=[], nextUpdate=0;
  onTick(()=>{
    if(now()<nextUpdate)return;
    nextUpdate=now()+.2;
    const player=humans().find(c=>{
      const s=field.state(c);
      return s.active&&s.help&&s.mode!=="Test"&&guides.has(s.selected);
    });
    const id=player&&field.state(player).selected;
    if(id===current)return;
    for(const entity of markers)if(entity.IsValid())entity.FireInput({input:"Disable"});
    markers=[];current=id;
    if(!id)return;
    const guide=guides.get(id);
    for(const [name,point,label] of [["peek",guide.near,"◆ PEEK · CROUCH"],["opponent",guide.far,"◆ OPPONENT"]]){
      const entity=Instance.FindEntityByName("vf_"+name);
      if(!entity)continue;
      entity.Teleport({position:{...point,z:point.z+3},angles:{pitch:0,yaw:0,roll:90}});
      entity.FireInput({input:"SetMessage",value:label});
      entity.FireInput({input:"Enable"});markers.push(entity);
    }
    say(hubLang(player,guide.ru,guide.en));
  });
})();
