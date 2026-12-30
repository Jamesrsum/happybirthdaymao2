/* Boot + debug scene routing.
 * Debug: index.html?scene=title|overworld|battle|wooloo|rhythm|ending|card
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
