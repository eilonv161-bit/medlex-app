export default function MiniBodyMap({
  view = 'front',
  imageSrc = '',
  isSplit = false,
  frameRatio = 0.4782608696,
  splitImageLeftByView = { front: '7.5%', back: '-106.1%' },
  hotspots = [],
  selectedHotspotId = '',
  onSelectHotspot,
  getHotspotLabel,
}) {
  const splitLeft = view === 'back' ? splitImageLeftByView.back : splitImageLeftByView.front

  return (
    <div className="mini-body-map" style={{ '--mini-body-ratio': String(frameRatio), '--mini-split-left': splitLeft }}>
      <img
        className={isSplit ? 'mini-body-image is-split' : 'mini-body-image'}
        src={imageSrc}
        alt="מפת גוף קטנה"
        loading="lazy"
      />
      <div className="mini-body-hotspots" aria-label="בחירת אזור גוף">
        {hotspots.map((spot) => (
          <button
            key={spot.id}
            type="button"
            className={selectedHotspotId === spot.id ? 'mini-hotspot is-active' : 'mini-hotspot'}
            style={{ left: `${spot.x}%`, top: `${spot.y}%`, width: `${spot.w}%`, height: `${spot.h}%` }}
            onClick={() => onSelectHotspot?.(spot)}
            aria-label={getHotspotLabel ? `בחר איבר: ${getHotspotLabel(spot, view)}` : `בחר איבר: ${spot.name}`}
          />
        ))}
      </div>
    </div>
  )
}
