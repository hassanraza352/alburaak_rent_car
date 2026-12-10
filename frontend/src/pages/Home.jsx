import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { loadCars, WA, money, overlaps, freeUntil, iso } from "../lib/cars.js";
import { api } from "../lib/api.js";
import { FaInstagram, FaTiktok } from "react-icons/fa";

const TODAY = iso(new Date());
const photo = (c) => c.img || "/images/car.webp";
const PICKUP_LOCATION = "Lahore";

// Stable empty values, taake useEffect ke dependencies baar baar na badlein
const EMPTY_LIST = [];
const EMPTY_OBJ = {};

// Pakistani mobile number: 03xx xxxxxxx, +92 3xx xxxxxxx ya 92 3xx xxxxxxx
const isValidPhone = (value) => {
  const cleaned = String(value || "").replace(/[\s\-()]/g, "");
  return /^(?:\+?92|0)3\d{9}$/.test(cleaned);
};

const isValidEmail = (value) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || "").trim());

// Pehli car jiski us rental type ki price ho (self ya driver)
const firstCarWithPrice = (list, key) => {
  const car = (list || []).find((c) => Number(c[key]) > 0);
  return car ? String(car.id) : "";
};

export default function Home() {
  const queryClient = useQueryClient();

  // Cars: cache se turant dikhenge, 5 min tak dobara fetch nahi honge
  const { data: carsData } = useQuery({
    queryKey: ["cars"],
    queryFn: api.getCars,
    placeholderData: loadCars, // loading ke waqt fallback data
  });
  const cars = carsData ?? EMPTY_LIST;

  // Settings: same caching
  const { data: settingsData } = useQuery({
    queryKey: ["settings"],
    queryFn: api.getSettings,
  });
  const settings = settingsData ?? EMPTY_OBJ;

  // Default: aaj se aaj tak
  const [fromIn, setFromIn] = useState(TODAY);
  const [toIn, setToIn] = useState(TODAY);
  const [range, setRange] = useState({ from: TODAY, to: TODAY });
  const [selectedCategory, setSelectedCategory] = useState("All");

  // Build category options from the cars currently loaded from the API.
  const categories = [
    "All",
    ...new Set(cars.map((car) => car.category).filter(Boolean)),
  ];

  const filteredCars =
    selectedCategory === "All"
      ? cars
      : cars.filter((car) => car.category === selectedCategory);

  const [selSelf, setSelSelf] = useState("");
  const [selDriver, setSelDriver] = useState("");
  const [loaderDone, setLoaderDone] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [customerDetails, setCustomerDetails] = useState({
    customerName: "",
    phone: "",
    email: "",
  });

  // Jab cars aayein ya background mein refresh hon, selection sambhalo.
  // Agar user ki chuni hui car abhi bhi valid hai to wahi rahegi.
  useEffect(() => {
    setSelSelf((prev) =>
      cars.some((c) => String(c.id) === prev && Number(c.self) > 0)
        ? prev
        : firstCarWithPrice(cars, "self")
    );
    setSelDriver((prev) =>
      cars.some((c) => String(c.id) === prev && Number(c.driver) > 0)
        ? prev
        : firstCarWithPrice(cars, "driver")
    );
  }, [cars]);

  const updateCustomer = (key) => (e) =>
    setCustomerDetails((v) => ({ ...v, [key]: e.target.value }));

  // Same page par section tak smooth scroll. "top" par page ke start tak jata hai.
  const scrollToSection = (e, id) => {
    e.preventDefault();
    setMenuOpen(false);

    if (id === "top") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else {
      const el = document.getElementById(id);
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    }

    window.history.replaceState(null, "", `#${id}`);
  };

  // Past dates allow nahi. "to" kabhi "from" se pehle nahi ho sakti.
  const onDate = (which, value) => {
    if (!value) return;
    if (value < TODAY) value = TODAY;

    let f = which === "from" ? value : fromIn;
    let t = which === "to" ? value : toIn;

    if (t < f) t = f;

    setFromIn(f);
    setToIn(t);
    setRange({ from: f, to: t });
  };

  const carById = (id) => cars.find((c) => String(c.id) === String(id));

  // Car selected dates par booked hai ya nahi
  const isBusy = (car) =>
    car ? overlaps(car, range.from, range.to) : false;

 
const startEmailBooking = async (car, rentalType) => {
  if (!car) {
    window.alert("Please select a car.");
    return;
  }

  const { customerName, phone, email } = customerDetails;

  if (!customerName.trim()) {
    window.alert("Please enter your full name.");
    return;
  }

  if (!isValidPhone(phone)) {
    window.alert("Please enter a valid mobile number.");
    return;
  }

  if (email.trim() && !isValidEmail(email)) {
    window.alert("Please enter a valid email address.");
    return;
  }

  if (overlaps(car, range.from, range.to)) {
    window.alert(
      "This car is already booked for the selected dates. Please choose different dates or another car."
    );
    return;
  }

  const originalPrice =
    Number(rentalType === "self" ? car.self : car.driver) || 0;

  if (originalPrice <= 0) {
    window.alert("This rental option is unavailable.");
    return;
  }

  const discount = Math.min(100, Math.max(0, Number(car.discount) || 0));

  const price = Math.round(
    originalPrice - (originalPrice * discount) / 100
  );

  const days =
    (new Date(range.to) - new Date(range.from)) / 86400000 + 1;

  const total = price * days;

  const type = rentalType === "self" ? "Self Drive" : "With Driver";

  try {
    // Create booking in database first
    const saved = await api.createBooking({
      customerName: customerName.trim(),
      phone: phone.trim(),
      email: email.trim(),
      carId: car.id,
      rentalType,
      pickupDate: range.from,
      returnDate: range.to,
      pickupLocation: PICKUP_LOCATION,
    });

    // Refresh cached data
    queryClient.invalidateQueries({ queryKey: ["cars"] });
    queryClient.invalidateQueries({ queryKey: ["bookings"] });

    const message = `Assalamualaikum Al Buraak!

I submitted booking request ${saved.bookingId}.

CUSTOMER DETAILS
Name: ${customerName.trim()}
Phone: ${phone.trim()}
Email: ${email.trim() || "Not provided"}

CAR DETAILS
Car: ${car.name}
Category: ${car.category || "Not specified"}
Color: ${car.color || "Not specified"}
Rental Type: ${type}

BOOKING DETAILS
Pickup Date: ${range.from}
Return Date: ${range.to}
Pickup Location: ${PICKUP_LOCATION}
Duration: ${days} day(s)

BILL DETAILS
Original Daily Rate: ${money(originalPrice)}
Discount: ${discount}%
Discounted Daily Rate: ${money(price)}
Total Days: ${days}
Total Bill: ${money(total)}

Please confirm availability and booking details. Thank you!`;

    const subject = `Booking Request ${saved.bookingId} - ${car.name}`;

    const mailtoUrl = `mailto:alburakautos@gmail.com?subject=${encodeURIComponent(
      subject
    )}&body=${encodeURIComponent(message)}`;

    window.location.href = mailtoUrl;

  } catch (error) {
    window.alert(error.message);
  }
};

  const startBooking = async (car, rentalType) => {
    if (!car) return;

    const { customerName, phone, email } = customerDetails;

    if (!customerName.trim()) {
      window.alert("Please enter your full name.");
      return;
    }

    if (!isValidPhone(phone)) {
      window.alert(
        "Please enter a valid mobile number, e.g. 03xx xxxxxxx or +92 3xx xxxxxxx."
      );
      return;
    }

    if (email.trim() && !isValidEmail(email)) {
      window.alert(
        "Please enter a valid email address, or leave the email field empty."
      );
      return;
    }

    if (overlaps(car, range.from, range.to)) {
      window.alert(
        "This car is already booked for the selected dates. Please choose different dates or another car."
      );
      return;
    }

    const cleanName = customerName.trim();
    const cleanPhone = phone.trim();
    const cleanEmail = email.trim();

    // Selected rental type ke mutabiq price calculate karo.
    const originalPrice =
      Number(rentalType === "self" ? car.self : car.driver) || 0;

    if (originalPrice <= 0) {
      window.alert("This rental option is unavailable.");
      return;
    }

    const discount = Math.min(100, Math.max(0, Number(car.discount) || 0));

    const price = Math.round(originalPrice - (originalPrice * discount) / 100);

    const days = (new Date(range.to) - new Date(range.from)) / 86400000 + 1;

    const total = price * days;

    try {
      const saved = await api.createBooking({
        customerName: cleanName,
        phone: cleanPhone,
        email: cleanEmail,
        carId: car.id,
        rentalType,
        pickupDate: range.from,
        returnDate: range.to,
        pickupLocation: PICKUP_LOCATION,
      });

      // Server par booking ban gayi, to cars aur bookings ka cache purana na rahe
      queryClient.invalidateQueries({ queryKey: ["cars"] });
      queryClient.invalidateQueries({ queryKey: ["bookings"] });

      const type = rentalType === "self" ? "Self Drive" : "With Driver";

      const message = `Assalamualaikum Al Buraak! I submitted booking request ${saved.bookingId}.

CUSTOMER DETAILS
Name: ${cleanName}
Phone: ${cleanPhone}
Email: ${cleanEmail || "Not provided"}

CAR DETAILS
Car: ${car.name}
Category: ${car.category || "Not specified"}
Color: ${car.color || "Not specified"}
Rental Type: ${type}

BOOKING DETAILS
Pickup Date: ${range.from}
Return Date: ${range.to}
Pickup Location: ${PICKUP_LOCATION}
Duration: ${days} day(s)

BILL DETAILS
Original Daily Rate: ${money(originalPrice)}
Discount: ${discount}%
Discounted Daily Rate: ${money(price)}
Total Days: ${days}
Total Bill: ${money(total)}

Please confirm availability and booking details. Thank you!`;

      const whatsappNumber = String(settings.whatsapp || WA).replace(/\D/g, "");

      const waUrl = `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(
        message
      )}`;
      window.location.href = waUrl;

      window.alert(
        "Your booking request has been saved. WhatsApp will open to send the details."
      );
    } catch (error) {
      window.alert(error.message);
    }
  };

// Loader: logo aur poora page load hone ke baad hi hide hoga
useEffect(() => {
  if (sessionStorage.getItem("loaderShown")) {
    setLoaderDone(true);
    return;
  }

  // Kam se kam 1.6 second loader dikhe (taake flash na ho)
  const minTime = new Promise((resolve) => setTimeout(resolve, 1600));

  // Poora page (images, styles, scripts) load ho
  const pageLoaded = new Promise((resolve) => {
    if (document.readyState === "complete") resolve();
    else window.addEventListener("load", resolve, { once: true });
  });

  // Logo ko pehle se download karo, taake loader mein turant dikhe
  const logoLoaded = new Promise((resolve) => {
    const img = new Image();
    img.onload = resolve;
    img.onerror = resolve; // logo na mile to bhi loader atak na jaye
    img.src = "/assets/logo.webp";
  });

  // Safety: agar kuch bahut slow ho to 8 second baad loader khud hide ho jaye
  const safety = new Promise((resolve) => setTimeout(resolve, 8000));

  Promise.race([
    Promise.all([minTime, pageLoaded, logoLoaded]),
    safety,
  ]).then(() => {
    setLoaderDone(true);
    sessionStorage.setItem("loaderShown", "true");
  });
}, []);

  // Nav shadow on scroll
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 10);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);

  // Reveal on scroll
  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((en) => {
          if (en.isIntersecting) {
            en.target.classList.add("in");
            io.unobserve(en.target);
          }
        });
      },
      { threshold: 0.12 }
    );
    document
      .querySelectorAll(".site .reveal:not(.in)")
      .forEach((el) => io.observe(el));
    return () => io.disconnect();
  });

  const selfCar = carById(selSelf);
  const driverCar = carById(selDriver);
  const selfBusy = isBusy(selfCar);
  const driverBusy = isBusy(driverCar);

  return (
    <div className="site">
      <div className={`loader ${loaderDone ? "done" : ""}`} id="loader" aria-hidden="true">
       <img
  className="loader-logo"
  src="/assets/logo.webp"
  alt="Al Buraak Logo"
  fetchPriority="high"
  loading="eager"
  decoding="async"
/>
        <div className="loader-road">
          <span className="loader-car">🚗</span>
        </div>
        <div className="loader-text">Getting the road ready...</div>
      </div>

      <header className={`nav ${scrolled ? "scrolled" : ""}`} id="nav">
        <div className="wrap nav-in">
          <a href="#top" className="brand" onClick={(e) => scrollToSection(e, "top")}>
            <img src="/assets/logo.webp" alt="Al Buraak logo" className="logo-img" />
          </a>
          <nav className={`menu ${menuOpen ? "open" : ""}`} id="menu">
            <a href="#fleet" onClick={(e) => scrollToSection(e, "fleet")}>Fleet</a>
            <a href="#why" onClick={(e) => scrollToSection(e, "why")}>Why us</a>
            <a href="#book" onClick={(e) => scrollToSection(e, "book")}>Book</a>
            <a href="#pricing" onClick={(e) => scrollToSection(e, "pricing")}>Rates</a>
            <a href="#location" onClick={(e) => scrollToSection(e, "location")}>Location</a>
            <a href="#faq" onClick={(e) => scrollToSection(e, "faq")}>FAQ</a>
          </nav>
          <div className="nav-actions">
            <a
              className="btn btn-red btn-sm"
              href={`https://wa.me/${String(settings.whatsapp || WA).replace(/\D/g, "")}`}
            >
              WhatsApp
            </a>
            <button
              className="burger"
              id="burger"
              aria-label="Open menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((o) => !o)}
            >
              <span></span>
              <span></span>
              <span></span>
            </button>
          </div>
        </div>
      </header>

      {/* Intro */}
      <section className="hero" id="top">
        <div className="wrap hero-in">
          <div className="hero-copy reveal">
            <p className="kicker">About Al Buraak</p>
            <h1>Car rental in Lahore, built on trust.</h1>
            <p className="lead">
              Al Buraak is a Lahore car rental company for families, professionals, event guests and travellers. Choose a self drive car or a car with an experienced driver. Every car is checked before handover, and every price is written clearly before you confirm.
            </p>
            <div className="hero-actions">
              <a className="btn btn-red" href="#fleet" onClick={(e) => scrollToSection(e, "fleet")}>
                See our cars
              </a>
              <a className="btn btn-ghost" href="#book" onClick={(e) => scrollToSection(e, "book")}>
                Self drive or with driver
              </a>
            </div>
            <ul className="hero-points">
              <li>Sedans and SUVs</li>
              <li>Self drive or with driver</li>
              <li>Book on WhatsApp, no login</li>
            </ul>
          </div>
        </div>
      </section>

      <section className="strip">
        <div className="wrap strip-in">
          <div><b>Same day</b><span>Delivery in most areas</span></div>
          <div><b>24/7</b><span>WhatsApp support</span></div>
          <div><b>Fixed</b><span>Daily rate, no hidden fees</span></div>
        </div>
      </section>

      {/* Why */}
      <section className="sec" id="why">
        <div className="wrap">
          <div className="head reveal">
            <p className="kicker">Why choose us</p>
            <h2>Simple rules we follow on every booking</h2>
          </div>
          <div className="grid-4">
            <article className="feature reveal">
              <span className="ico">✓</span>
              <h3>Checked before every trip</h3>
              <p>Oil, tyres, brakes and AC are checked before handover, and we share a photo report on WhatsApp.</p>
            </article>
            <article className="feature reveal">
              <span className="ico">₨</span>
              <h3>Clear pricing</h3>
              <p>The daily rate you see is the rate you pay. Fuel and driver charges are written in the quote first.</p>
            </article>
            <article className="feature reveal">
              <span className="ico">👤</span>
              <h3>Trained drivers</h3>
              <p>Our drivers know Lahore's roads, arrive on time and can plan airport or wedding schedules.</p>
            </article>
            <article className="feature reveal">
              <span className="ico">⏱</span>
              <h3>Quick booking</h3>
              <p>No account or app. Pick a car, send one WhatsApp message and we confirm the details with you.</p>
            </article>
          </div>
        </div>
      </section>

      {/* Fleet */}
      <section className="sec sec-grey" id="fleet">
        <div className="wrap">
          <div className="head head-row reveal">
            <div>
              <p className="kicker">Our fleet</p>
              <h2>Select a car</h2>
              <p className="sub">Open any car to see its specs, rates and availability calendar.</p>
            </div>
            <div className="filters">
              <div className="dates-bar">
                <label>
                  From
                  <input
                    type="date"
                    id="fromDate"
                    min={TODAY}
                    value={fromIn}
                    onChange={(e) => onDate("from", e.target.value)}
                  />
                </label>
                <label>
                  To
                  <input
                    type="date"
                    id="toDate"
                    min={fromIn || TODAY}
                    value={toIn}
                    onChange={(e) => onDate("to", e.target.value)}
                  />
                </label>
              </div>

              <div className="category-filter">
                <label>
                  Category
                  <select
                    value={selectedCategory}
                    onChange={(e) => setSelectedCategory(e.target.value)}
                  >
                    {categories.map((category) => (
                      <option key={category} value={category}>
                        {category}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>
          </div>
          <div className="cars" id="cars">
            {filteredCars.map((c) => {
              const busy = overlaps(c, range.from, range.to);
              return (
                <Link className="car reveal in" key={c.id} to={`/car/${c.id}`}>
                  <div className="car-img">
                    <img src={photo(c)} alt={c.name} loading="lazy" />
                    <span className={`tag-avail ${busy ? "busy" : ""}`}>
                      {busy ? "Booked" : "Available"}
                    </span>
                  </div>
                  <div className="car-body">
                    <div className="car-top">
                      <div>
                        <h3>{c.name}</h3>
                        <small>{c.fuel}</small>
                      </div>

                      <div className="car-price">
                        {Number(c.self) > 0 ? (
                          <>
                            {Number(c.discount) > 0 ? (
                              <>
                                <div className="discount-price">
                                  <span className="old-price">{money(c.self)}</span>
                                  <span className="discount-badge">{c.discount}% OFF</span>
                                </div>
                                <strong className="new-price">
                                  {money(
                                    Math.round(
                                      Number(c.self) -
                                        (Number(c.self) * Number(c.discount)) / 100
                                    )
                                  )}
                                </strong>
                              </>
                            ) : (
                              money(c.self)
                            )}
                            <small>Self Drive / day</small>
                          </>
                        ) : Number(c.driver) > 0 ? (
                          <>
                            {Number(c.discount) > 0 ? (
                              <>
                                <div className="discount-price">
                                  <span className="old-price">{money(c.driver)}</span>
                                  <span className="discount-badge">{c.discount}% OFF</span>
                                </div>
                                <strong className="new-price">
                                  {money(
                                    Math.round(
                                      Number(c.driver) -
                                        (Number(c.driver) * Number(c.discount)) / 100
                                    )
                                  )}
                                </strong>
                              </>
                            ) : (
                              money(c.driver)
                            )}
                            <small>With Driver / day</small>
                          </>
                        ) : (
                          <strong>Not Available</strong>
                        )}
                      </div>
                    </div>
                    <div className="specs-mini">
                      <span>{c.seats} seats</span>
                      <span>{c.category}</span>
                      <span>{c.trans}</span>
                      {c.color && <span>{c.color}</span>}
                    </div>
                    <p className={`status ${busy ? "busy" : ""}`}>
                      {busy
                        ? "“Click View Details to check availability on the calendar.”"
                        : `Available`}
                    </p>
                    <span className="view">View details →</span>
                  </div>
                </Link>
              );
            })}
            {filteredCars.length === 0 && (
              <p className="empty">
                {cars.length === 0
                  ? "No cars available right now."
                  : "No cars available in this category."}
              </p>
            )}
          </div>
        </div>
      </section>

      {/* Book */}
      <section className="sec" id="book">
        <div className="wrap">
          <div className="head reveal">
            <p className="kicker">Book now</p>
            <h2>Self drive or with driver</h2>
            <p className="sub">
              Choose a car and a rental type, then book on WhatsApp. We confirm the total and pick-up time with you.
            </p>
          </div>
          <div className="booking-details reveal">
            <label>
              Full name
              <input
                type="text"
                value={customerDetails.customerName}
                onChange={updateCustomer("customerName")}
                placeholder="Your name"
                required
              />
            </label>
            <label>
              Phone / WhatsApp
              <input
                type="tel"
                value={customerDetails.phone}
                onChange={updateCustomer("phone")}
                placeholder="03xx xxxxxxx"
                required
              />
            </label>
            <label>
              Email (optional)
              <input
                type="email"
                value={customerDetails.email}
                onChange={updateCustomer("email")}
                placeholder="you@example.com"
              />
            </label>
            <label>
              Pickup location
              <input
                type="text"
                value={PICKUP_LOCATION}
                readOnly
                placeholder="Lahore"
                required
              />
            </label>
          </div>

          <div className="book-grid">
            {/* SELF DRIVE */}
            {cars.some((c) => Number(c.self) > 0) && (
              <article className="book-card reveal">
                <span className="tag-dark">Option 1</span>
                <h3>Self drive</h3>
                <p>
                  You drive the car yourself. Bring a valid driving license
                  and your CNIC.
                </p>

                <ul>
                  <li>Driving license required</li>
                  <li>Refundable security deposit</li>
                  <li>Fuel returned at the same level</li>
                </ul>

                <label className="field">
                  Select car
                  <select
                    className="car-select"
                    value={selSelf}
                    onChange={(e) => setSelSelf(e.target.value)}
                  >
                    {cars
                      .filter((c) => Number(c.self) > 0)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} {c.color ? `(${c.color})` : ""}
                        </option>
                      ))}
                  </select>
                </label>

                <button
                  className="btn btn-black btn-block book-btn"
                  type="button"
                  disabled={!selfCar || Number(selfCar.self) <= 0 || selfBusy}
                  onClick={() => startBooking(selfCar, "self")}
                >
                  {selfBusy ? "Not available for these dates" : "Book now on WhatsApp"}
                </button>

                <button
                  className="btn btn-black btn-block book-btn email-book-btn"
                  type="button"
                  disabled={!selfCar || Number(selfCar.self) <= 0 || selfBusy}
                  onClick={() => startEmailBooking(selfCar, "self")}
                >
                  {selfBusy ? "Not available for these dates" : "Book via Email"}
                </button>
              </article>
            )}

            {/* WITH DRIVER */}
            {cars.some((c) => Number(c.driver) > 0) && (
              <article className="book-card featured reveal">
                <span className="tag-red">Most booked</span>
                <h3>With driver</h3>
                <p>
                  An experienced driver takes care of the car. Ideal for
                  weddings, events, airport trips and long days.
                </p>

                <ul>
                  <li>Driver included in the quote</li>
                  <li>Hourly rate for short trips</li>
                  <li>Outstation trips with fixed quote</li>
                </ul>

                <label className="field">
                  Select car
                  <select
                    className="car-select"
                    value={selDriver}
                    onChange={(e) => setSelDriver(e.target.value)}
                  >
                    {cars
                      .filter((c) => Number(c.driver) > 0)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} {c.color ? `(${c.color})` : ""}
                        </option>
                      ))}
                  </select>
                </label>

                <button
                  className="btn btn-red btn-block book-btn"
                  type="button"
                  disabled={!driverCar || Number(driverCar.driver) <= 0 || driverBusy}
                  onClick={() => startBooking(driverCar, "driver")}
                >
                  {driverBusy ? "Not available for these dates" : "Book now on WhatsApp"}
                </button>

                <button
                  className="btn btn-black btn-block book-btn email-book-btn"
                  type="button"
                  disabled={!driverCar || Number(driverCar.driver) <= 0 || driverBusy}
                  onClick={() => startEmailBooking(driverCar, "driver")}
                >
                  {driverBusy ? "Not available for these dates" : "Book via Email"}
                </button>
              </article>
            )}
          </div>
        </div>
      </section>

      <div className="wrap">
        <p className="wa-note">
          Prefer to talk first? WhatsApp us on{" "}
          <a href={`https://wa.me/${String(settings.whatsapp || WA).replace(/\D/g, "")}`}>
            {settings.phone || "+92 313 044 6260"}
          </a>
        </p>
      </div>

      {/* Pricing */}
      <section className="sec sec-grey" id="pricing">
        <div className="wrap">
          <div className="head reveal">
            <p className="kicker">Rates</p>
            <h2>Daily rates in PKR</h2>
            <p className="sub">Final quote is confirmed on WhatsApp based on your dates and route.</p>
          </div>
          <div className="rates reveal">
            <table>
              <thead>
                <tr>
                  <th>Car</th>
                  <th>Self drive / day</th>
                  <th>With driver / day</th>
                </tr>
              </thead>
              <tbody>
                {cars.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <b>
                        {c.name} {c.color ? `(${c.color})` : ""}
                      </b>
                    </td>
                    <td>
                      <div className="pricing-cell">
                        {Number(c.self) > 0 ? (
                          Number(c.discount) > 0 ? (
                            <>
                              <span className="pricing-old">{money(c.self)}</span>
                              <span className="pricing-discount">{c.discount}% OFF</span>
                              <strong className="pricing-new">
                                {money(Math.round(c.self - (c.self * c.discount) / 100))}
                              </strong>
                            </>
                          ) : (
                            <strong className="pricing-normal">{money(c.self)}</strong>
                          )
                        ) : (
                          <strong className="pricing-normal">-</strong>
                        )}
                      </div>
                    </td>
                    <td>
                      <div className="pricing-cell">
                        {Number(c.driver) > 0 ? (
                          Number(c.discount) > 0 ? (
                            <>
                              <span className="pricing-old">{money(c.driver)}</span>
                              <span className="pricing-discount">{c.discount}% OFF</span>
                              <strong className="pricing-new">
                                {money(Math.round(c.driver - (c.driver * c.discount) / 100))}
                              </strong>
                            </>
                          ) : (
                            <strong className="pricing-normal">{money(c.driver)}</strong>
                          )
                        ) : (
                          <strong className="pricing-normal">-</strong>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* How */}
      <section className="sec sec-dark" id="how">
        <div className="wrap">
          <div className="head reveal">
            <p className="kicker">How it works</p>
            <h2>Four steps from choosing to driving</h2>
          </div>
          <ol className="steps">
            <li className="reveal"><span>1</span><h3>Select a car</h3><p>Open the car and check the dates that are free.</p></li>
            <li className="reveal"><span>2</span><h3>Send a message</h3><p>Tap Book now on WhatsApp. The details are filled in for you.</p></li>
            <li className="reveal"><span>3</span><h3>Confirm the quote</h3><p>We confirm the total, pick-up point and time with you.</p></li>
            <li className="reveal"><span>4</span><h3>Pick up and go</h3><p>Bring your CNIC and license, check the car together and start.</p></li>
          </ol>
        </div>
      </section>

      {/* Areas */}
      <section className="sec">
        <div className="wrap split">
          <div className="reveal">
            <p className="kicker">Service areas</p>
            <h2>We deliver across Lahore</h2>
            <p className="sub">
              Choose a pick-up area when you book. Delivery to your home, office or the airport is available for a small extra fee.
            </p>
            <div className="tags">
              <span>Gulberg</span>
              <span>DHA</span>
              <span>Johar Town</span>
              <span>Model Town</span>
              <span>Bahria Town</span>
              <span>Lahore Airport</span>
              <span>Mall Road</span>
              <span>Wapda Town</span>
            </div>
          </div>
          <div className="reveal">
            <ul className="check">
              <li>
                <b>Airport pick-up and drop-off</b>
                <span>We track the flight time so the driver is ready when you land.</span>
              </li>
              <li>
                <b>Weddings and events</b>
                <span>Clean, well-kept cars for family functions.</span>
              </li>
              <li>
                <b>Outstation trips</b>
                <span>Trips from Lahore to nearby cities with a fixed quote.</span>
              </li>
            </ul>
          </div>
        </div>
      </section>

      {/* Location */}
      <section className="sec sec-grey" id="location">
        <div className="wrap">
          <div className="head reveal">
            <p className="kicker">Find us</p>
            <h2>Our Lahore office</h2>
          </div>
          <div className="loc">
            <div className="map" aria-label="Al Buraak office map">
              {/* <iframe
                title="Al Buraak office location"
                width="100%"
                height="400"
                style={{ border: 0, display: "block" }}
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
                src={`https://www.google.com/maps?q=${
                  settings.latitude !== null &&
                  settings.latitude !== undefined &&
                  settings.longitude !== null &&
                  settings.longitude !== undefined
                    ? `${settings.latitude},${settings.longitude}`
                    : encodeURIComponent(settings.mapLocation || settings.address || "Lahore, Pakistan")
                }&output=embed`}
              ></iframe> */}
              <div className="map-badge">
                {settings.mapLocation || settings.city || "Lahore, Pakistan"}
              </div>
            </div>
            <div className="loc-info reveal">
              <h3>Al Buraak Office</h3>
              <p>{settings.address || "Lahore, Pakistan"}</p>
              <dl>
                <dt>Phone</dt>
                <dd>{settings.phone || "+92 313 044 6260"}</dd>
                <dt>WhatsApp</dt>
                <dd>{settings.whatsapp || "+92 313 044 6260"}</dd>
                <dt>Email</dt>
                <dd>{settings.email || "alburakautos@gmail.com"}</dd>
                <dt>Hours</dt>
                <dd>Open 24 Hours, 7 Days a Week</dd>
              </dl>
              <a
                className="btn btn-black"
                href={
                  settings.googleMapsUrl ||
                  `https://maps.google.com/?q=${encodeURIComponent(settings.mapLocation || settings.address || "Lahore")}`
                }
                target="_blank"
                rel="noopener"
              >
                Open in Google Maps
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="sec" id="faq">
        <div className="wrap narrow">
          <div className="head reveal">
            <p className="kicker">Questions</p>
            <h2>Frequently asked</h2>
          </div>
          <div className="faq">
            <details className="reveal">
              <summary>What documents do I need?</summary>
              <p>A valid CNIC or passport, and a driving license for self drive. We keep copies on file for the trip only.</p>
            </details>
            <details className="reveal">
              <summary>Is there a mileage limit?</summary>
              <p>Daily rentals include a fair daily distance. Extra kilometres are charged at a fixed rate, shown in your quote.</p>
            </details>
            <details className="reveal">
              <summary>Can I change my dates after booking?</summary>
              <p>Yes, if the car is free. Message us on WhatsApp at least 12 hours before pick-up.</p>
            </details>
            <details className="reveal">
              <summary>What if the car breaks down?</summary>
              <p>Call or WhatsApp us right away. We send a replacement car or a recovery vehicle as soon as possible.</p>
            </details>
          </div>
        </div>
      </section>

      <footer className="foot">
        <div className="wrap foot-in">
          <div>
            <img src="/assets/logo.webp" alt="Al Buraak" className="logo-img logo-light" />
            <p>Car rental in Lahore. Self drive or with driver.</p>
          </div>

          <div>
            <h4>Explore</h4>
            <a href="#fleet" onClick={(e) => scrollToSection(e, "fleet")}>Fleet</a>
            <a href="#book" onClick={(e) => scrollToSection(e, "book")}>Book</a>
            <a href="#pricing" onClick={(e) => scrollToSection(e, "pricing")}>Rates</a>
            <a href="#faq" onClick={(e) => scrollToSection(e, "faq")}>FAQ</a>
          </div>

          <div>
            <h4>Contact</h4>
            <a href={`tel:${(settings.phone || "+923130446260").replace(/\s/g, "")}`}>
              {settings.phone || "+92 313 044 6260"}
            </a>
            <a href={`mailto:${settings.email || "alburakautos@gmail.com"}`}>
              {settings.email || "alburakautos@gmail.com"}
            </a>

            <a href="https://www.instagram.com/albur_aak?utm_source=qr&evlk=d2VnNHZmZHY5eHZ6/" target="_blank" rel="noopener noreferrer">
              <FaInstagram size={24} />
            </a>

            <a href="https://www.tiktok.com/@alburakr86?_r=1&_t=ZS-9C1j9VTdKMO" target="_blank" rel="noopener noreferrer">
              <FaTiktok size={24} />
            </a>
          </div>
        </div>

        <div className="footer-credit-line">
          © {new Date().getFullYear()} Al Buraak. All Rights Reserved.
          <span className="footer-built">
            Built by
            <a href="https://code-stack-vibes.vercel.app/" rel="noopener noreferrer">
              Code Stack Vibes <span>↗</span>
            </a>
          </span>
        </div>
      </footer>
    </div>
  );
}