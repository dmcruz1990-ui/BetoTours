
import React, { useState, useEffect } from 'react';
import Navbar from './components/Navbar.tsx';
import TourCard from './components/TourCard.tsx';
import ChatWidget from './components/ChatWidget.tsx';
import Blog from './components/Blog.tsx';
import AdminPanel from './components/AdminPanel.tsx';
import { TOURS } from './data/tours.ts';
import { Tour } from './types.ts';
import { supabase } from './lib/supabase.ts';

type View = 'home' | 'tours' | 'about' | 'contact' | 'blog' | 'admin';

// Red de seguridad: si algo del panel falla, se muestra un aviso con el error en vez de una pantalla en blanco.
class PanelSeguro extends React.Component<{ children: React.ReactNode }, { error: Error | null }> {
  declare props: Readonly<{ children: React.ReactNode }>;
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error) { console.error('Error en el panel:', error); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="max-w-xl mx-auto my-24 p-6 bg-red-50 border border-red-200 rounded-2xl text-center">
        <p className="text-lg font-bold text-red-700 mb-2">El panel tuvo un problema al mostrar los datos</p>
        <p className="text-sm text-gray-600 mb-4">Toma una captura de este mensaje y envíasela a Diego.</p>
        <pre className="text-xs text-left bg-white border rounded-lg p-3 overflow-auto mb-4">{String(this.state.error?.message || this.state.error)}</pre>
        <button onClick={() => location.reload()} className="px-5 py-2.5 bg-red-600 text-white rounded-xl font-bold">Recargar</button>
      </div>
    );
  }
}

// Routing: acepta tanto /#/admin como /admin (Netlify redirige el path a index.html)
const VALID_VIEWS = ['blog', 'admin', 'tours', 'about', 'contact'];
const viewFromHash = (): View => {
  const h = window.location.hash.replace(/^#\/?/, '').toLowerCase();
  if (VALID_VIEWS.includes(h)) return h as View;
  const p = window.location.pathname.replace(/^\/+|\/+$/g, '').toLowerCase();
  if (VALID_VIEWS.includes(p)) return p as View;
  return 'home';
};

interface Participant {
  fullName: string;
  docType: string;
  docNumber: string;
  age: string;
  phone: string;
}

const App: React.FC = () => {
  const [currentView, setCurrentView] = useState<View>(viewFromHash());
  const [selectedTour, setSelectedTour] = useState<Tour | null>(null);
  const [currentImageIndex, setCurrentImageIndex] = useState(0);
  const [language, setLanguage] = useState<'es' | 'en'>('es');
  // Disponibilidad de tours: { [tourId]: boolean }
  const [tourAvailability, setTourAvailability] = useState<Record<string, boolean>>({});

  // Estado para la reserva
  const [numPeople, setNumPeople] = useState<number>(1);
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [participants, setParticipants] = useState<Participant[]>([{ fullName: '', docType: 'CC', docNumber: '', age: '', phone: '' }]);

  // Mantener la vista sincronizada con el hash (botón atrás del navegador, enlaces directos)
  useEffect(() => {
    const onHash = () => setCurrentView(viewFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const navigate = (view: View) => {
    window.location.hash = view === 'home' ? '/' : `/${view}`;
    setCurrentView(view);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Cargar disponibilidad de tours desde Supabase
  useEffect(() => {
    (async () => {
      const { data, error } = await supabase
        .from('availability')
        .select('ref_id, is_available')
        .eq('kind', 'tour');
      if (!error && data) {
        const map: Record<string, boolean> = {};
        data.forEach((r: any) => { map[r.ref_id] = r.is_available; });
        setTourAvailability(map);
      }
    })();
  }, []);

  useEffect(() => {
    setNumPeople(1);
    setSelectedDate('');
    setParticipants([{ fullName: '', docType: 'CC', docNumber: '', age: '', phone: '' }]);
    setCurrentImageIndex(0);
  }, [selectedTour]);

  const handleNumPeopleChange = (val: number) => {
    const n = Math.max(1, Math.min(20, val));
    setNumPeople(n);
    const newParticipants = [...participants];
    if (n > participants.length) {
      for (let i = participants.length; i < n; i++) {
        newParticipants.push({ fullName: '', docType: 'CC', docNumber: '', age: '', phone: '' });
      }
    } else {
      newParticipants.splice(n);
    }
    setParticipants(newParticipants);
  };

  const handleParticipantChange = (index: number, field: keyof Participant, value: string) => {
    const newParticipants = [...participants];
    (newParticipants[index] as any)[field] = value;
    setParticipants(newParticipants);
  };

  const handleNextImage = () => {
    if (selectedTour?.gallery) {
      setCurrentImageIndex((prev) => (prev + 1) % selectedTour.gallery!.length);
    }
  };

  const handlePrevImage = () => {
    if (selectedTour?.gallery) {
      setCurrentImageIndex((prev) => (prev - 1 + selectedTour.gallery!.length) % selectedTour.gallery!.length);
    }
  };

  const handleBooking = (tour: Tour) => {
    if (!selectedDate) {
      alert(language === 'es' ? "¡Eh ave maría! Por favor elija una fecha para el tour." : "Oh boy! Please choose a date for the tour.");
      return;
    }

    const incomplete = participants.some(p => !p.fullName.trim() || !p.docNumber.trim() || !p.age.trim() || !p.phone.trim());
    if (incomplete) {
      alert(language === 'es' ? "¡Parce! Por favor llene todos los datos (nombre, documento, edad y celular) de los viajeros." : "Buddy! Please fill in all details (name, ID, age, and phone) for all travelers.");
      return;
    }

    let passengersText = participants.map((p, i) => 
      `👉 *Viajero ${i + 1}:* ${p.fullName} (${p.age} años) - ${p.docType}: ${p.docNumber} - Cel: ${p.phone}`
    ).join('\n');

    const tourTitle = language === 'es' ? tour.title : tour.titleEn;
    const message = language === 'es' 
      ? `¡Hola Beto! 👋\n\nMe interesa el tour: *${tourTitle}*\n📅 Fecha: *${selectedDate}*\n👥 Personas: *${numPeople}*\n\n*Datos de los viajeros:*\n${passengersText}\n\n¿Tienen disponibilidad?`
      : `Hi Beto! 👋\n\nI'm interested in: *${tourTitle}*\n📅 Date: *${selectedDate}*\n👥 People: *${numPeople}*\n\n*Traveler details:*\n${passengersText}\n\nAvailability?`;
    
    window.open(`https://wa.me/573332482626?text=${encodeURIComponent(message)}`, '_blank');
  };

  const translations = {
    heroTitle: language === 'es' ? '¡MEDELLÍN TE ESPERA, PARCE!' : 'MEDELLÍN IS WAITING FOR YOU, BUDDY!',
    heroSub: language === 'es' ? 'La experiencia más auténtica con guías locales de verdad.' : 'The most authentic experience with real local guides.',
    heroBtn: language === 'es' ? 'Ver Todos los Planes' : 'See All Plans',
    featuredTitle: language === 'es' ? 'Planes Destacados' : 'Featured Plans',
    featuredSub: language === 'es' ? 'Lo que todo el mundo quiere conocer.' : 'What everyone wants to explore.',
    viewAll: language === 'es' ? 'Ver todos' : 'View all',
    safeTitle: language === 'es' ? '100% Seguro' : '100% Safe',
    safeDesc: language === 'es' ? 'Seguros de ley y RNT al día.' : 'Full legal insurance and RNT.',
    friendlyTitle: language === 'es' ? 'Atención Paisa' : 'Paisa Friendly',
    friendlyDesc: language === 'es' ? 'Beto y su equipo te dan la bienvenida.' : 'Beto and his team welcome you.',
    localTitle: language === 'es' ? 'Guías Locales' : 'Local Guides',
    localDesc: language === 'es' ? 'La historia real de nuestra tierra.' : 'The real history of our land.',
    catalogTitle: language === 'es' ? 'Nuestras Aventuras' : 'Our Adventures',
    catalogSub: language === 'es' ? '"Pura sabrosura antioqueña"' : '"Pure Antioquian flavor"',
    aboutTitle: language === 'es' ? 'Quién es Beto' : 'Who is Beto',
    aboutP1: language === 'es' ? 'Beto es más que un guía, es un parcero enamorado de Medellín.' : 'Beto is more than a guide, he is a buddy in love with Medellin.',
    contactTitle: language === 'es' ? '¡Escríbenos pues!' : 'Message us then!',
    contactSub: language === 'es' ? 'Estamos listos para planear tu viaje.' : 'Ready to help you plan your trip.',
    contactBtn: language === 'es' ? 'WhatsApp Directo' : 'Direct WhatsApp',
    reserveBtn: language === 'es' ? 'Reservar ahora' : 'Book now',
    howMany: language === 'es' ? '¿Cuántos vienen?' : 'How many are coming?',
    travelDate: language === 'es' ? 'Fecha del tour' : 'Tour Date',
    fullName: language === 'es' ? 'Nombre completo' : 'Full Name',
    docNum: language === 'es' ? 'Documento' : 'ID Number',
    age: language === 'es' ? 'Edad' : 'Age',
    docType: language === 'es' ? 'Tipo de Doc.' : 'ID Type',
    perPerson: language === 'es' ? 'por persona' : 'per person',
    highlightsLabel: language === 'es' ? '¡Lo que te espera!' : 'What awaits you!',
    includesLabel: language === 'es' ? '¿Qué incluye?' : 'Includes',
    traveler: language === 'es' ? 'Viajero' : 'Traveler',
    modalReserveTitle: language === 'es' ? '¡Reserve ya!' : 'Book now!',
    phone: language === 'es' ? 'Número de celular' : 'Phone Number',
    stayTitle: language === 'es' ? '¿Buscas quedarte en Medellín?' : 'Looking to stay in Medellín?',
    staySub: language === 'es' ? 'Conoce nuestros aparta suites amoblados en el corazón de la ciudad: cómodos, privados y a pocos minutos del Centro.' : 'Check out our furnished apart-suites in the heart of the city: cozy, private and minutes from Downtown.',
    stayBtn: language === 'es' ? 'Ver alojamientos' : 'View stays'
  };

  const renderHome = () => (
    <div className="animate-in fade-in duration-500">
      <section className="relative h-[70vh] flex items-center justify-center overflow-hidden">
        <img 
          src="https://i.ibb.co/cSPNgmLN/grok-video-3ef9328c-3171-4ff7-9c9c-095328da2d6e.gif" 
          className="absolute inset-0 w-full h-full object-cover" 
          alt="Beto Tours" 
        />
        <div className="absolute inset-0 bg-black/40"></div>
        <div className="relative text-center text-white px-4">
          <h1 className="text-5xl md:text-7xl font-black mb-4 font-paisa drop-shadow-2xl">{translations.heroTitle}</h1>
          <p className="text-xl md:text-2xl mb-8 font-semibold drop-shadow-lg">{translations.heroSub}</p>
          <button onClick={() => setCurrentView('tours')} className="bg-green-600 hover:bg-green-700 text-white px-10 py-4 rounded-full font-bold transition shadow-2xl hover:scale-105">
            {translations.heroBtn}
          </button>
        </div>
      </section>
      <section className="relative overflow-hidden paisa-gradient text-white">
        <div className="max-w-7xl mx-auto px-4 py-12 flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="flex items-center gap-5 text-center md:text-left flex-col md:flex-row">
            <div className="w-16 h-16 rounded-2xl bg-white/15 backdrop-blur flex items-center justify-center flex-shrink-0 border border-white/20">
              <i className="fa-solid fa-building text-3xl text-white"></i>
            </div>
            <div>
              <h2 className="text-2xl md:text-3xl font-black drop-shadow">{translations.stayTitle}</h2>
              <p className="text-white/90 mt-1 max-w-xl font-medium">{translations.staySub}</p>
            </div>
          </div>
          <a
            href="/alojamientos.html"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 bg-white text-green-700 font-black px-8 py-4 rounded-full whitespace-nowrap shadow-2xl hover:scale-105 transition"
          >
            {translations.stayBtn}
            <i className="fa-solid fa-arrow-right"></i>
          </a>
        </div>
      </section>
      <section className="py-16 max-w-7xl mx-auto px-4">
        <h2 className="text-3xl font-black mb-10">{translations.featuredTitle}</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          {TOURS.slice(0, 3).map(tour => (
            <TourCard key={tour.id} tour={tour} onSelect={setSelectedTour} language={language} available={tourAvailability[tour.id]} />
          ))}
        </div>
      </section>
    </div>
  );

  return (
    <div className="min-h-screen bg-white">
      <Navbar onNavigate={navigate} currentView={currentView} language={language} onLanguageChange={setLanguage} />
      <main className="pt-20">
        {currentView === 'home' && renderHome()}
        {currentView === 'blog' && <Blog language={language} />}
        {currentView === 'admin' && <PanelSeguro><AdminPanel language={language} /></PanelSeguro>}
        {currentView === 'tours' && (
          <div className="py-12 max-w-7xl mx-auto px-4">
            <h1 className="text-4xl font-black mb-10">{translations.catalogTitle}</h1>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
              {TOURS.map(tour => (
                <TourCard key={tour.id} tour={tour} onSelect={setSelectedTour} language={language} available={tourAvailability[tour.id]} />
              ))}
            </div>
          </div>
        )}
        {currentView === 'about' && (
          <section className="py-20 text-center max-w-3xl mx-auto px-4">
            <img src="https://i.ibb.co/wNvw8VZp/Gemini-Generated-Image-12fj6q12fj6q12fj.jpg" alt="Beto" className="w-32 h-32 rounded-full mx-auto mb-6 border-4 border-green-600" />
            <h1 className="text-3xl font-black mb-6">{translations.aboutTitle}</h1>
            <p className="text-lg text-gray-700 leading-relaxed">{translations.aboutP1}</p>
          </section>
        )}
        {currentView === 'contact' && (
          <div className="py-20 text-center max-w-lg mx-auto px-4">
            <h1 className="text-3xl font-black mb-6">{translations.contactTitle}</h1>
            <p className="mb-8">{translations.contactSub}</p>
            <a href="https://wa.me/573332482626" className="bg-green-500 hover:bg-green-600 text-white py-4 px-8 rounded-2xl font-bold mt-4 inline-flex items-center text-xl shadow-lg transition-transform hover:scale-105">
              <i className="fa-brands fa-whatsapp mr-3 text-2xl"></i>
              {translations.contactBtn}
            </a>
          </div>
        )}
      </main>

      {selectedTour && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/80" onClick={() => setSelectedTour(null)}></div>
          <div className="relative bg-white rounded-3xl w-full max-w-5xl max-h-[90vh] overflow-y-auto flex flex-col lg:flex-row shadow-2xl animate-in zoom-in-95 duration-200">
            <button 
              onClick={() => setSelectedTour(null)} 
              className="absolute top-4 right-4 z-[110] w-10 h-10 bg-white/90 backdrop-blur rounded-full flex items-center justify-center shadow-lg hover:bg-white transition"
            >
              <i className="fa-solid fa-xmark text-xl text-gray-800"></i>
            </button>
            
            {/* Carousel Side */}
            <div className="lg:w-1/2 h-80 lg:h-auto relative group bg-gray-900">
              {(() => {
                const imgSrc = selectedTour.gallery ? selectedTour.gallery[currentImageIndex] : selectedTour.image;
                const isPromoFlyer = imgSrc.includes('WhatsApp-Image');
                return (
                  <img
                    src={imgSrc}
                    className={`w-full h-full ${isPromoFlyer ? 'object-contain' : 'object-cover'}`}
                    alt={selectedTour.title}
                  />
                );
              })()}
              {selectedTour.gallery && selectedTour.gallery.length > 1 && (
                <>
                  <button 
                    onClick={handlePrevImage}
                    className="absolute left-4 top-1/2 -translate-y-1/2 w-10 h-10 bg-black/30 hover:bg-black/50 text-white rounded-full flex items-center justify-center transition opacity-0 group-hover:opacity-100"
                  >
                    <i className="fa-solid fa-chevron-left"></i>
                  </button>
                  <button 
                    onClick={handleNextImage}
                    className="absolute right-4 top-1/2 -translate-y-1/2 w-10 h-10 bg-black/30 hover:bg-black/50 text-white rounded-full flex items-center justify-center transition opacity-0 group-hover:opacity-100"
                  >
                    <i className="fa-solid fa-chevron-right"></i>
                  </button>
                  <div className="absolute bottom-6 left-1/2 -translate-x-1/2 flex space-x-2">
                    {selectedTour.gallery.map((_, i) => (
                      <button 
                        key={i} 
                        onClick={() => setCurrentImageIndex(i)}
                        className={`w-2.5 h-2.5 rounded-full transition-all ${currentImageIndex === i ? 'bg-white scale-125' : 'bg-white/50'}`}
                      />
                    ))}
                  </div>
                </>
              )}
            </div>

            {/* Info Side */}
            <div className="lg:w-1/2 p-8 overflow-y-auto custom-scrollbar">
              <h3 className="text-3xl font-black mb-2 text-gray-900 leading-tight">
                {language === 'es' ? selectedTour.title : selectedTour.titleEn}
              </h3>
              <div className="flex items-center space-x-2 mb-6">
                <span className="text-2xl font-black text-green-600">{selectedTour.price}</span>
                <span className="text-gray-400 text-sm font-medium">/ {translations.perPerson}</span>
              </div>
              
              <div className="mb-8">
                <h4 className="font-bold mb-4 text-lg text-gray-800 border-b pb-2">{translations.highlightsLabel}</h4>
                <div className="space-y-3">
                  {(language === 'es' ? selectedTour.highlights : selectedTour.highlightsEn).map((h, i) => (
                    <div key={i} className="text-gray-600 flex items-start text-sm md:text-base">
                      <i className="fa-solid fa-check text-green-500 mr-3 mt-1 text-sm"></i>
                      <span>{h}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-green-50 p-6 rounded-2xl border border-green-100 shadow-inner">
                <h4 className="font-bold mb-6 text-center text-green-800 uppercase tracking-wider">{translations.modalReserveTitle}</h4>
                
                {/* Selector de Fecha */}
                <div className="mb-6 bg-white p-4 rounded-xl shadow-sm border border-green-100">
                  <label className="block text-sm font-bold text-gray-700 mb-2 flex items-center">
                    <i className="fa-solid fa-calendar-days mr-2 text-green-600"></i>
                    {translations.travelDate}
                  </label>
                  <input 
                    type="date" 
                    value={selectedDate}
                    min={new Date().toISOString().split('T')[0]}
                    onChange={(e) => setSelectedDate(e.target.value)}
                    className="w-full p-2 border-2 border-green-50 rounded-lg focus:border-green-500 focus:outline-none transition-all text-sm"
                  />
                </div>

                <div className="flex items-center justify-between mb-6 bg-white p-4 rounded-xl shadow-sm border border-green-100">
                  <span className="font-bold text-gray-700">{translations.howMany}</span>
                  <div className="flex items-center space-x-4">
                    <button 
                      onClick={() => handleNumPeopleChange(numPeople - 1)} 
                      className="w-10 h-10 border-2 border-green-200 rounded-full flex items-center justify-center text-green-600 hover:bg-green-100 transition"
                    >
                      <i className="fa-solid fa-minus"></i>
                    </button>
                    <span className="font-black text-xl w-8 text-center">{numPeople}</span>
                    <button 
                      onClick={() => handleNumPeopleChange(numPeople + 1)} 
                      className="w-10 h-10 border-2 border-green-200 rounded-full flex items-center justify-center text-green-600 hover:bg-green-100 transition"
                    >
                      <i className="fa-solid fa-plus"></i>
                    </button>
                  </div>
                </div>
                
                <div className="space-y-4 mb-8 max-h-[400px] overflow-y-auto pr-2 custom-scrollbar">
                  {participants.map((p, idx) => (
                    <div key={idx} className="bg-white p-4 rounded-2xl border border-green-100 shadow-sm transition-all hover:shadow-md">
                      <p className="text-xs font-bold text-green-600 mb-3 uppercase flex items-center">
                        <i className="fa-solid fa-user-circle mr-2"></i>
                        {translations.traveler} {idx + 1}
                      </p>
                      
                      <input 
                        type="text" 
                        placeholder={translations.fullName} 
                        value={p.fullName} 
                        onChange={(e) => handleParticipantChange(idx, 'fullName', e.target.value)} 
                        className="w-full text-sm p-3 mb-3 border border-gray-100 rounded-xl focus:ring-2 focus:ring-green-500 focus:outline-none transition-all bg-gray-50" 
                      />
                      
                      <div className="grid grid-cols-2 gap-3 mb-3">
                        <div className="space-y-1">
                          <label className="text-[10px] font-bold text-gray-400 uppercase ml-2">{translations.docType}</label>
                          <select 
                            value={p.docType} 
                            onChange={(e) => handleParticipantChange(idx, 'docType', e.target.value)} 
                            className="w-full text-xs p-3 border border-gray-100 rounded-xl focus:ring-2 focus:ring-green-500 focus:outline-none transition-all bg-gray-50 font-medium"
                          >
                            <option value="CC">CC</option>
                            <option value="CE">CE</option>
                            <option value="Pasaporte">Pasaporte</option>
                            <option value="Registro Civil">Registro Civil</option>
                            <option value="TI">TI</option>
                          </select>
                        </div>
                        <div className="space-y-1">
                          <label className="text-[10px] font-bold text-gray-400 uppercase ml-2">{translations.age}</label>
                          <input 
                            type="number" 
                            placeholder={translations.age} 
                            value={p.age} 
                            onChange={(e) => handleParticipantChange(idx, 'age', e.target.value)} 
                            className="w-full text-sm p-3 border border-gray-100 rounded-xl focus:ring-2 focus:ring-green-500 focus:outline-none transition-all bg-gray-50" 
                          />
                        </div>
                      </div>
                      
                      <input
                        type="text"
                        placeholder={translations.docNum}
                        value={p.docNumber}
                        onChange={(e) => handleParticipantChange(idx, 'docNumber', e.target.value)}
                        className="w-full text-sm p-3 mb-3 border border-gray-100 rounded-xl focus:ring-2 focus:ring-green-500 focus:outline-none transition-all bg-gray-50"
                      />

                      <input
                        type="tel"
                        placeholder={translations.phone}
                        value={p.phone}
                        onChange={(e) => handleParticipantChange(idx, 'phone', e.target.value)}
                        className="w-full text-sm p-3 border border-gray-100 rounded-xl focus:ring-2 focus:ring-green-500 focus:outline-none transition-all bg-gray-50"
                      />
                    </div>
                  ))}
                </div>
                
                <button 
                  onClick={() => handleBooking(selectedTour)} 
                  className="w-full py-5 bg-green-600 text-white rounded-2xl font-black text-lg hover:bg-green-700 transition shadow-xl hover:scale-[1.02] flex items-center justify-center"
                >
                  <i className="fa-brands fa-whatsapp mr-3 text-2xl"></i>
                  {translations.reserveBtn}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      <ChatWidget language={language} />
    </div>
  );
};

export default App;
