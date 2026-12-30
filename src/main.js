/* Boot + debug scene routing.
 * Debug: index.html?scene=title|overworld|meet|battle|wooloo|rhythm|ending|card
 *        &ff=N  fast-forwards N frames at boot (for screenshots). */

function startStage(name) {
  switch (name) {
    case 'battle':
      OW.init('battle');
      Game.setScene(Battle);
      break;
    case 'wooloo':
      OW.init('wooloo');
      Game.setScene(WoolooGame);
      break;
    case 'rhythm':
      OW.init('rhythm');
      Game.setScene(RhythmGame);
      break;
    case 'ending':
      OW.init('ending');
      Game.setScene(OW);
      break;
    case 'meet': {                     // debug: jump to the moment MAO reaches JAMES' forest gap
      OW.init('start');
      const pl = OW.player, mk = OW.followers[0];
      pl.x = 25; pl.y = JAMES_TRIGGER_ROW; pl.dir = DIR.down; pl.px = pl.x * TILE; pl.py = pl.y * TILE;
      if (mk) { mk.x = 25; mk.y = JAMES_TRIGGER_ROW - 1; mk.px = mk.x * TILE; mk.py = mk.y * TILE; mk.dir = DIR.down; }
      Story.flags.jamesTriggered = true;
      Game.setScene(OW);
      OW.run(OW.jamesScript());
      break;
    }
    case 'card':
      Game.setScene(Card);
      break;
    case 'title':
      Game.setScene(Title);
      break;
    case 'overworld':
    default:
      OW.init('start');
      Game.setScene(OW);
      OW.run((function* () { yield* waitFrames(24); yield* say(TEXT.intro); })());
      break;
  }
}

loadAssets().then(() => {
  Font.init();
  MapData.build();
  const params = new URLSearchParams(location.search);
  const scene = params.get('scene');
  if (scene && scene !== 'title') startStage(scene);
  else Game.setScene(Title);
  Fade.fadeIn(20);
  // dev: ?ff=N fast-forwards N frames at boot (handy for headless screenshots)
  const ff = parseInt(params.get('ff') || '0', 10);
  for (let i = 0; i < ff; i++) update();
  requestAnimationFrame(loop);
});
