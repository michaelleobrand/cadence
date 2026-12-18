import { useEffect, useState } from 'react';
import { Check, ChevronRight, Image, Music, Play, Square, Star } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { ArtImg, Card, CardTitle, CoinStack, DemoBadge, Modal, Tabs } from '../components/ui';
import { useToast } from '../components/toast';
import { useAppState, useDispatch } from '../state/store';
import { CATALOG, type StoreCategory, type StoreItem } from './storeCatalog';
import { useAuth } from '../cloud/auth';
import { api } from '../cloud/api';
import { friendlyError } from '../cloud/errors';
import { previewRecord, stopRecordPreview } from '../audio/records';

type Tab = 'all' | StoreCategory | 'boosts';
const slotFor = (c: StoreCategory) => (c === 'themes' ? 'theme' : c === 'records' ? 'record' : 'profile') as 'theme' | 'record' | 'profile';

function Price({ n }: { n: number }) {
  return <span className="price"><CoinStack /><span>{n}</span><span className="sr-only"> demo coins</span></span>;
}

export function Store() {
  const { store, settings } = useAppState();
  const dispatch = useDispatch();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>('all');
  const [preview, setPreview] = useState<StoreItem | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  useEffect(() => () => stopRecordPreview(), []);
  const togglePreview = (it: StoreItem) => {
    if (playing === it.id) { stopRecordPreview(); setPlaying(null); return; }
    setPlaying(it.id);
    previewRecord(it.id, settings.volume, () => setPlaying((p) => (p === it.id ? null : p)));
  };
  const owned = (id: string) => store.owned.includes(id);
  const equipped = (it: StoreItem) => store.equipped[slotFor(it.category)] === it.id;
  const items = (c: StoreCategory) => CATALOG.filter((i) => i.category === c);
  const show = (c: StoreCategory) => tab === 'all' || tab === c;

  const auth = useAuth();
  const signedIn = auth.status === 'ready';
  const coinWord = signedIn ? 'coins' : 'demo coins';
  // Signed in: the server checks the balance and ownership; the local copy is refreshed afterwards.
  const buy = async (it: StoreItem) => {
    if (store.coins < it.price) { toast(`Not enough ${coinWord}. Finish focus sessions to earn more.`); return; }
    if (signedIn) {
      try {
        const r = await api.purchase(it.id);
        toast(r.status === 'purchased' ? `${it.name} unlocked.` : r.status === 'owned' ? 'You already own that.' : 'Not enough coins yet.');
        await auth.refresh();
      } catch (e) { toast(friendlyError(e)); }
      return;
    }
    dispatch({ type: 'store/buy', id: it.id, price: it.price });
    toast(`${it.name} unlocked with demo coins.`);
  };
  const equip = async (it: StoreItem) => {
    if (signedIn) {
      try { await api.equip(it.id); await auth.refresh(); toast(`${it.name} equipped.`); } catch (e) { toast(friendlyError(e)); }
      return;
    }
    dispatch({ type: 'store/equip', id: it.id, slot: slotFor(it.category) }); toast(`${it.name} equipped.`);
  };

  return (
    <div className="page paper">
      <PageHeader title="Store" actions={<span className="coin-balance" title="Coins are earned from verified focus sessions. Not real money."><CoinStack className="coin-lg" />{store.coins.toLocaleString()}<DemoBadge>{signedIn ? 'Coins' : 'Demo coins'}</DemoBadge></span>}>
        <Tabs label="Store categories" value={tab} onChange={setTab} tabs={[{ id: 'all', label: 'All' }, { id: 'themes', label: 'Themes' }, { id: 'records', label: 'Records & Sounds' }, { id: 'profile', label: 'Profile' }, { id: 'boosts', label: 'Boosts' }]} />
      </PageHeader>

      {tab === 'boosts' ? (
        <Card className="boosts">
          <CardTitle icon={<Star />}>Boosts</CardTitle>
          <p className="set-note">Cadence won’t sell anything that changes learning outcomes, marks or streak rules. Boosts are not part of this prototype; this tab is a placeholder.</p>
        </Card>
      ) : (
        <div className={`store-grid ${tab !== 'all' ? 'is-single' : ''}`}>
          {show('themes') && (
            <div className="stack store-left">
              {tab === 'all' && (
                <section className="store-banner" aria-label="Featured: Vinyl Study Themes">
                  <ArtImg name="store/featured-vinyl-scene" className="store-banner-art" sizes="(min-width: 1100px) 50vw, 95vw" eager />
                  <div className="store-banner-text">
                    <h2>Vinyl Study Themes</h2>
                    <p>New themes to make your study space your own.</p>
                    <button type="button" className="btn btn-cream" onClick={() => setTab('themes')}>Explore Themes <ChevronRight size="1.1rem" aria-hidden="true" /></button>
                  </div>
                </section>
              )}
              <Card className="store-section">
                <CardTitle icon={<Image />} aside={tab === 'all' && <button type="button" className="link-quiet view-all" onClick={() => setTab('themes')}>View All <ChevronRight size="1rem" aria-hidden="true" /></button>}>Study Themes</CardTitle>
                <div className="theme-row">
                  {items('themes').map((it) => (
                    <article key={it.id} className="theme-card">
                      <img src={it.art} srcSet={it.srcSet} sizes="14rem" loading="lazy" decoding="async" alt={`${it.name} theme artwork`} />
                      <div className="theme-meta">
                        <h3>{it.name}</h3>
                        <div className="theme-foot">
                          {owned(it.id) ? <span className="owned">{equipped(it) ? <><Check size="0.9rem" aria-hidden="true" /> In use</> : 'Owned'}</span> : <Price n={it.price} />}
                          <button type="button" className="btn btn-pill" onClick={() => setPreview(it)}>Preview</button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              </Card>
            </div>
          )}
          <div className="stack store-right">
            {show('records') && (
              <Card className="store-section">
                <CardTitle icon={<Music />} aside={tab === 'all' && <button type="button" className="link-quiet view-all" onClick={() => setTab('records')}>View All <ChevronRight size="1rem" aria-hidden="true" /></button>}>Records &amp; Focus Sounds</CardTitle>
                <div className="tile-row">
                  {items('records').map((it) => (
                    <article key={it.id} className="tile">
                      <button type="button" className="tile-art-btn" onClick={() => setPreview(it)} aria-label={`Preview ${it.name}`}>
                        <img src={it.art} srcSet={it.srcSet} sizes="9rem" loading="lazy" decoding="async" alt="" className={playing === it.id ? 'is-playing' : ''} />
                      </button>
                      <h3>{it.name}</h3>
                      <div className="tile-foot">
                        {owned(it.id) ? <span className="owned">{equipped(it) ? 'In use' : 'Owned'}</span> : <Price n={it.price} />}
                        <button type="button" className={`round-btn sm${playing === it.id ? ' is-playing' : ''}`} data-sfx="none" aria-label={playing === it.id ? `Stop the ${it.name} preview` : `Hear ${it.name}`} title={playing === it.id ? 'Stop' : 'Hear a preview'}
                          onClick={() => togglePreview(it)}>
                          {playing === it.id ? <Square size="0.8rem" fill="currentColor" aria-hidden="true" /> : <Play size="0.9rem" aria-hidden="true" />}
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              </Card>
            )}
            {show('profile') && (
              <Card className="store-section">
                <CardTitle icon={<Star />} aside={tab === 'all' && <button type="button" className="link-quiet view-all" onClick={() => setTab('profile')}>View All <ChevronRight size="1rem" aria-hidden="true" /></button>}>Profile Upgrades</CardTitle>
                <div className="tile-row">
                  {items('profile').map((it) => (
                    <button type="button" key={it.id} className="tile tile-btn" onClick={() => setPreview(it)} aria-label={`Preview ${it.name}`}>
                      <img src={it.art} srcSet={it.srcSet} sizes="7rem" loading="lazy" decoding="async" alt="" className="tile-icon" />
                      <span className="tile-name">{it.name}</span>
                      {owned(it.id) ? <span className="owned">{equipped(it) ? 'In use' : 'Owned'}</span> : <Price n={it.price} />}
                    </button>
                  ))}
                </div>
              </Card>
            )}
          </div>
        </div>
      )}

      <Modal open={!!preview} title={preview?.name ?? ''} onClose={() => { stopRecordPreview(); setPreview(null); }} footer={preview && (
        <>
          <button type="button" className="btn btn-ghost" onClick={() => setPreview(null)}>Close</button>
          {owned(preview.id)
            ? <button type="button" className="btn btn-primary" disabled={equipped(preview)} onClick={() => equip(preview)}>{equipped(preview) ? 'In use' : 'Use this'}</button>
            : <button type="button" className="btn btn-primary" onClick={() => buy(preview)}>Unlock for {preview.price} {coinWord}</button>}
        </>
      )}>
        {preview && (
          <div className="preview">
            <img src={preview.art} srcSet={preview.srcSet} sizes="28rem" alt={`${preview.name} artwork`} />
            <p>{preview.blurb}</p>
            {preview.category === 'records' && (
              <button type="button" className="btn btn-outline btn-sm preview-listen" data-sfx="none" onClick={() => togglePreview(preview)}>
                {playing === preview.id ? <><Square size="0.8rem" fill="currentColor" aria-hidden="true" /> Stop</> : <><Play size="0.9rem" aria-hidden="true" /> Hear it</>}
              </button>
            )}
            {preview.category === 'records' && <p className="fine">Equipping a record marks it as your current record. The turntable keeps its painted label in this prototype.</p>}
            <p className="fine">Demo coins only. No real purchases, payments or music licensing.</p>
          </div>
        )}
      </Modal>
    </div>
  );
}
