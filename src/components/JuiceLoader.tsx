type JuiceLoaderProps = { message?: string }

export default function JuiceLoader({ message = 'Getting your drinks ready' }: JuiceLoaderProps) {
  return <div role="status" aria-live="polite" className="juice-loader min-h-dvh bg-[#fffbf4]">
    <div className="juice-loader__content">
      <div className="juice-loader__art" aria-hidden="true">
        <span className="juice-loader__straw" />
        <span className="juice-loader__citrus"><i /></span>
        <span className="juice-loader__glass"><i className="juice-loader__liquid"><b /><b /><b /></i></span>
      </div>
      <p>{message}<span className="juice-loader__ellipsis" aria-hidden="true">…</span></p>
    </div>
  </div>
}
