export function StudioStory() {
  return (
    <div className="story" aria-hidden="true">
      <div className="play">
        <div className="play-chrome">
          <i />
          <i />
          <i />
          <span className="play-url">studio.page</span>
        </div>
        <div className="play-stage">
          <div className="act act-line">
            <p className="play-sentence">A page for a studio</p>
          </div>
          <div className="act act-wire">
            <i className="wire w-bar" />
            <i className="wire w-hero" />
            <span className="wire-cols">
              <i className="wire" />
              <i className="wire" />
              <i className="wire" />
            </span>
          </div>
          <div className="act act-live">
            <div className="live-bar">Studio</div>
            <div className="live-hero">
              <b>One product</b>
              <span>Saturday, in the window</span>
            </div>
            <div className="live-cols">
              <i data-gem="aquamarine">The work</i>
              <i data-gem="topaz">The offer</i>
              <i data-gem="emerald">The visit</i>
            </div>
            <p className="live-ask">
              Who is it for? <b>The public</b>
            </p>
          </div>
          <div className="act act-hand">
            <span className="hand-line h1">"template": "website"</span>
            <span className="hand-line h2">"who": "public"</span>
            <span className="hand-line h3">"hold": "nothing"</span>
            <em className="hand-ready">ready</em>
          </div>
        </div>
      </div>
    </div>
  );
}
