import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  loadCars,
  money,
  iso,
  fmtDate,
  overlaps,
  isBooked,
  freeUntil,
} from "../lib/cars.js";
import { api } from "../lib/api.js";

const TODAY_DATE = new Date();
const TODAY = iso(TODAY_DATE);
const START_YEAR = TODAY_DATE.getFullYear();
const START_MONTH = TODAY_DATE.getMonth();
const MAX_MONTHS = 12;
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const PICKUP_LOCATION = "Lahore";

// Stable empty values, taake useEffect ke dependencies baar baar na badlein
const EMPTY_LIST = [];
const EMPTY_OBJ = {};

// Social URLs bina "https://" ke save ho jayen to unhe theek karta hai.
const normalizeUrl = (url) => {
  const u = String(url || "").trim();
  if (!u) return "";
  return /^https?:\/\//i.test(u) ? u : `https://${u}`;
};

// Pakistani mobile number validation
const isValidPhone = (value) => {
  const cleaned = String(value || "").replace(/[\s\-()]/g, "");
  return /^(?:\+?92|0)3\d{9}$/.test(cleaned);
};

const isValidEmail = (value) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || "").trim());

export default function CarPage() {
  const { id } = useParams();
  const navigate = useNavigate();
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

  const [selectedImage, setSelectedImage] = useState("");
  const [monthOffset, setMonthOffset] = useState(0);

  const touchStartX = useRef(null);

  const [customerDetails, setCustomerDetails] = useState({
    customerName: "",
    phone: "",
    email: "",
    pickupLocation: PICKUP_LOCATION,
  });

  const updateCustomer = (key) => (e) =>
    setCustomerDetails((v) => ({
      ...v,
      [key]: e.target.value,
    }));

  // Home page par fleet section tak smooth scroll.
  const goToFleet = (e) => {
    e.preventDefault();
    navigate("/");

    let tries = 0;

    const tryScroll = () => {
      const el = document.getElementById("fleet");

      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }

      if (++tries < 30) setTimeout(tryScroll, 50);
    };

    setTimeout(tryScroll, 0);
  };

  const car = cars.find((c) => String(c.id) === String(id)) || cars[0];

  // Car images
  const carImages = car
    ? [
        ...new Set([
          ...(Array.isArray(car.images) ? car.images : []),
          ...(car.img ? [car.img] : []),
        ]),
      ]
        .filter(Boolean)
        .slice(0, 4)
    : [];

  const activeImage = carImages.includes(selectedImage)
    ? selectedImage
    : carImages[0] || "/images/car.webp";

  const activeIndex = carImages.indexOf(activeImage);

  const thumbnailImages = carImages.filter(
    (image) => image !== activeImage
  );

  useEffect(() => {
    setSelectedImage("");
  }, [id]);

  // Change main image
  const changeImage = (index) => {
    if (!carImages.length) return;

    const nextIndex =
      (index + carImages.length) % carImages.length;

    setSelectedImage(carImages[nextIndex]);
  };

  const previousImage = () => {
    changeImage(activeIndex - 1);
  };

  const nextImage = () => {
    changeImage(activeIndex + 1);
  };

  // Swipe handling
  const handleTouchStart = (e) => {
    touchStartX.current = e.touches[0].clientX;
  };

  const handleTouchEnd = (e) => {
    if (touchStartX.current === null) return;

    const touchEndX = e.changedTouches[0].clientX;
    const difference = touchStartX.current - touchEndX;

    if (Math.abs(difference) > 50) {
      if (difference > 0) {
        nextImage();
      } else {
        previousImage();
      }
    }

    touchStartX.current = null;
  };

  const [type, setType] = useState("self");

  // Default dates
  const [fromIn, setFromIn] = useState(TODAY);
  const [toIn, setToIn] = useState(TODAY);

  const [range, setRange] = useState({
    from: TODAY,
    to: TODAY,
  });

  useEffect(() => {
    if (car) document.title = `${car.name} | Al Buraak`;
    else document.title = "Car details | Al Buraak";
  }, [car]);

  // Date validation
  const onDate = (which, value) => {
    if (!value) return;
    if (value < TODAY) value = TODAY;

    const f = which === "from" ? value : fromIn;
    const t = which === "to" ? value : toIn;

    if (which === "from") setFromIn(value);
    else setToIn(value);

    if (f && t && t >= f) {
      setRange({ from: f, to: t });
    }
  };

  if (!car) {
    return (
      <div className="site">
        <header className="nav">
          <div className="wrap nav-in">
            <Link to="/" className="brand">
              <img
                src="/assets/logo.webp"
                alt="Al Buraak logo"
                className="logo-img"
              />
            </Link>

            <a className="back" href="/#fleet" onClick={goToFleet}>
              ← All cars
            </a>
          </div>
        </header>

        <main className="wrap car-page">
          <p className="empty">No car found.</p>
        </main>
      </div>
    );
  }

  // Rental availability
  const selfAvailable = Number(car.self) > 0;
  const driverAvailable = Number(car.driver) > 0;

  const hasRentalOption = selfAvailable || driverAvailable;

  // Selected option automatically falls back to an available option.
  const selectedType = selfAvailable
    ? type === "driver" && driverAvailable
      ? "driver"
      : "self"
    : driverAvailable
      ? "driver"
      : "self";

  const self = selectedType === "self";

  // Selected rental type's original price
  const originalPrice = Number(
    self ? car.self : car.driver
  ) || 0;

  // Discount calculation
  const discount = Math.min(
    100,
    Math.max(0, Number(car.discount) || 0)
  );

  const price = Math.round(
    originalPrice - (originalPrice * discount) / 100
  );

  const busy = overlaps(car, range.from, range.to);

  const days =
    (new Date(range.to) - new Date(range.from)) / 86400000 + 1;

  const total = price * days;

  // Booking function (WhatsApp)
  const startBooking = async () => {
    if (!hasRentalOption || originalPrice <= 0) {
      window.alert("No rental option is available for this car.");
      return;
    }

    if (busy) {
      window.alert(
        "This car is already booked on some of your selected dates. Please choose other dates."
      );
      return;
    }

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

    const pickupLocation = PICKUP_LOCATION;
    const cleanName = customerName.trim();
    const cleanPhone = phone.trim();
    const cleanEmail = email.trim();

    try {
      const saved = await api.createBooking({
        customerName: cleanName,
        phone: cleanPhone,
        email: cleanEmail,
        carId: car.id,
        rentalType: selectedType,
        pickupDate: range.from,
        returnDate: range.to,
        pickupLocation,
      });

      // Server par booking ban gayi, to cars aur bookings ka cache purana na rahe
      queryClient.invalidateQueries({ queryKey: ["cars"] });
      queryClient.invalidateQueries({ queryKey: ["bookings"] });

      const message = `Assalamualaikum Al Buraak! I submitted booking request ${saved.bookingId}.

CUSTOMER DETAILS
Name: ${cleanName}
Phone: ${cleanPhone}
Email: ${cleanEmail || "Not provided"}

CAR DETAILS
Car: ${car.name}
Category: ${car.category || "Not specified"}
Color: ${car.color || "Not specified"}
Rental Type: ${self ? "Self Drive" : "With Driver"}

BOOKING DETAILS
Pickup Date: ${range.from}
Return Date: ${range.to}
Pickup Location: ${pickupLocation}
Duration: ${days} day(s)

BILL DETAILS
Original Daily Rate: ${money(originalPrice)}
Discount: ${discount}%
Discounted Daily Rate: ${money(price)}
Total Days: ${days}
Total Bill: ${money(total)}

Please confirm availability and booking details. Thank you!`;

      const whatsappNumber = String(
        settings.whatsapp || "923130446260"
      ).replace(/\D/g, "");

      const waUrl =
        `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(message)}`;

      // Open WhatsApp in the same tab
      window.location.href = waUrl;
    } catch (error) {
      window.alert(error.message);
    }
  };

  // Booking function (Email)
 
const startEmailBooking = async () => {
  if (!hasRentalOption || originalPrice <= 0) {
    window.alert("No rental option is available for this car.");
    return;
  }

  if (busy) {
    window.alert(
      "This car is already booked on some of your selected dates. Please choose other dates."
    );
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

  const cleanName = customerName.trim();
  const cleanPhone = phone.trim();
  const cleanEmail = email.trim();

  const pickupLocation = PICKUP_LOCATION;

  try {
    // First create booking in database
    const saved = await api.createBooking({
      customerName: cleanName,
      phone: cleanPhone,
      email: cleanEmail,
      carId: car.id,
      rentalType: selectedType,
      pickupDate: range.from,
      returnDate: range.to,
      pickupLocation,
    });

    // Refresh cars and bookings cache
    queryClient.invalidateQueries({ queryKey: ["cars"] });
    queryClient.invalidateQueries({ queryKey: ["bookings"] });

    const message = `Assalamualaikum Al Buraak!

I submitted booking request ${saved.bookingId}.

CUSTOMER DETAILS
Name: ${cleanName}
Phone: ${cleanPhone}
Email: ${cleanEmail || "Not provided"}

CAR DETAILS
Car: ${car.name}
Category: ${car.category || "Not specified"}
Color: ${car.color || "Not specified"}
Rental Type: ${self ? "Self Drive" : "With Driver"}

BOOKING DETAILS
Pickup Date: ${range.from}
Return Date: ${range.to}
Pickup Location: ${pickupLocation}
Duration: ${days} day(s)

BILL DETAILS
Original Daily Rate: ${money(originalPrice)}
Discount: ${discount}%
Discounted Daily Rate: ${money(price)}
Total Days: ${days}
Total Bill: ${money(total)}

Please confirm availability and booking details. Thank you!`;

    const subject = `Booking Request ${saved.bookingId} - ${car.name}`;

    const mailtoUrl =
      `mailto:alburakautos@gmail.com?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`;

    // Open email application
    window.location.href = mailtoUrl;

  } catch (error) {
    window.alert(error.message);
  }
};


  // Calendar
  const viewDate = new Date(
    START_YEAR,
    START_MONTH + monthOffset,
    1
  );

  const y = viewDate.getFullYear();
  const m = viewDate.getMonth();

  const monthLabel = viewDate.toLocaleString("en-US", {
    month: "long",
    year: "numeric",
  });

  const first = new Date(y, m, 1).getDay();
  const count = new Date(y, m + 1, 0).getDate();

  const cells = [];

  for (let i = 0; i < first; i++) {
    cells.push(
      <div key={`b${i}`} className="day blank" />
    );
  }

  for (let d = 1; d <= count; d++) {
    const key = iso(new Date(y, m, d));

    const booked = isBooked(car, key);

    const cls = booked
      ? "booked"
      : key < TODAY
        ? "past"
        : "free";

    const picked =
      key >= range.from && key <= range.to ? " picked" : "";

    cells.push(
      <div
        key={d}
        className={`day ${cls}${picked}`}
        title={fmtDate(key)}
      >
        {d}
      </div>
    );
  }

  const calendar = (
    <div className="month">
      <div className="cal-nav">
        <button
          type="button"
          className="cal-btn"
          onClick={() => setMonthOffset((v) => v - 1)}
          disabled={monthOffset === 0}
          aria-label="Previous month"
        >
          &#10094;
        </button>

        <h4>{monthLabel}</h4>

        <button
          type="button"
          className="cal-btn"
          onClick={() => setMonthOffset((v) => v + 1)}
          disabled={monthOffset >= MAX_MONTHS - 1}
          aria-label="Next month"
        >
          &#10095;
        </button>
      </div>

      <div className="grid-cal">
        {WEEKDAYS.map((d) => (
          <div key={d} className="wd">
            {d}
          </div>
        ))}

        {cells}
      </div>
    </div>
  );

  return (
    <div className="site">
      <header className="nav">
        <div className="wrap nav-in">
          <Link to="/" className="brand">
            <img
              src="/assets/logo.webp"
              alt="Al Buraak logo"
              className="logo-img"
            />
          </Link>

          <a className="back" href="/#fleet" onClick={goToFleet}>
            ← All cars
          </a>
        </div>
      </header>

      <main className="wrap car-page" id="page">
        <p className="crumbs">
          <Link to="/">Home</Link> /
          <a href="/#fleet" onClick={goToFleet}> Fleet</a> /
          <span> {car.name}</span>
        </p>

        {/* CAR GALLERY */}
        <section className="car-hero">
          <div className="car-gallery">
            {/* MAIN IMAGE */}
            <div
              className="car-stage"
              onTouchStart={handleTouchStart}
              onTouchEnd={handleTouchEnd}
            >
              <img
                key={activeImage}
                src={activeImage}
                alt={car.name}
                draggable="false"
                onError={(e) => {
                  e.currentTarget.src = "/images/car.webp";
                }}
              />

              {carImages.length > 1 && (
                <>
                  <button
                    type="button"
                    className="gallery-arrow gallery-prev"
                    onClick={previousImage}
                    aria-label="Previous image"
                  >
                    &#10094;
                  </button>

                  <button
                    type="button"
                    className="gallery-arrow gallery-next"
                    onClick={nextImage}
                    aria-label="Next image"
                  >
                    &#10095;
                  </button>

                  <span className="gallery-counter">
                    {activeIndex + 1} / {carImages.length}
                  </span>
                </>
              )}
            </div>

            {/* THUMBNAILS */}
            {thumbnailImages.length > 0 && (
              <div className="car-thumbnails">
                {thumbnailImages.map((image, index) => (
                  <button
                    key={`${image}-${index}`}
                    type="button"
                    className="car-thumbnail"
                    onClick={() => setSelectedImage(image)}
                    aria-label={`View car image ${index + 2}`}
                  >
                    <img
                      src={image}
                      alt={`${car.name} view ${index + 2}`}
                      loading="lazy"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="car-main">
            <p className="kicker">Car rental · Lahore</p>

            <h1>{car.name}</h1>

            <p className="lead">{car.desc}</p>

            <ul className="specs">
              <li>
                Seats<b>{car.seats}</b>
              </li>

              <li>
                Category<b>{car.category}</b>
              </li>

              <li>
                Transmission<b>{car.trans}</b>
              </li>

              <li>
                Fuel<b>{car.fuel}</b>
              </li>

              {car.color && (
                <li>
                  Colour<b>{car.color}</b>
                </li>
              )}
            </ul>
          </div>
        </section>

        <section className="car-grid">
          <div className="panel">
            <h2>Choose rental type</h2>

            {hasRentalOption ? (
              <div className="seg">
                {selfAvailable && (
                  <button
                    type="button"
                    className={`seg-btn ${self ? "on" : ""}`}
                    aria-pressed={self}
                    onClick={() => setType("self")}
                  >
                    Self drive

                    {discount > 0 ? (
                      <>
                        <del>{money(car.self)}</del>

                        <strong>
                          {money(
                            Math.round(
                              Number(car.self) -
                              (Number(car.self) * discount) / 100
                            )
                          )}
                        </strong>

                        <small>{discount}% OFF / day</small>
                      </>
                    ) : (
                      <small>{money(car.self)} / day</small>
                    )}
                  </button>
                )}

                {driverAvailable && (
                  <button
                    type="button"
                    className={`seg-btn ${!self ? "on" : ""}`}
                    aria-pressed={!self}
                    onClick={() => setType("driver")}
                  >
                    With driver

                    {discount > 0 ? (
                      <>
                        <del>{money(car.driver)}</del>

                        <strong>
                          {money(
                            Math.round(
                              Number(car.driver) -
                              (Number(car.driver) * discount) / 100
                            )
                          )}
                        </strong>

                        <small>{discount}% OFF / day</small>
                      </>
                    ) : (
                      <small>{money(car.driver)} / day</small>
                    )}
                  </button>
                )}
              </div>
            ) : (
              <div className="avail-box busy">
                This car is currently unavailable for rental.
              </div>
            )}

            {hasRentalOption && (
              <ul className="opt-list">
                {self ? (
                  <>
                    <li>
                      You drive. Driving license and CNIC required.
                    </li>
                    <li>
                      Refundable security deposit at handover.
                    </li>
                  </>
                ) : (
                  <>
                    <li>Driver included in the quote.</li>
                    <li>
                      Driver's food and rest time covered in the total.
                    </li>
                  </>
                )}
              </ul>
            )}

            <h2>Your booking details</h2>

            <div className="booking-details car-booking-details">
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

            <h2>Pick your dates</h2>

            <div className="dates-row">
              <label>
                From
                <input
                  type="date"
                  id="from"
                  min={TODAY}
                  value={fromIn}
                  onChange={(e) =>
                    onDate("from", e.target.value)
                  }
                />
              </label>

              <label>
                To
                <input
                  type="date"
                  id="to"
                  min={fromIn || TODAY}
                  value={toIn}
                  onChange={(e) =>
                    onDate("to", e.target.value)
                  }
                />
              </label>
            </div>

            <div className={`avail-box ${busy ? "busy" : "ok"}`}>
              {busy
                ? "This car is booked on some of these dates. Pick other dates or message us."
                : `Available on your dates. Free until ${freeUntil(car, range.from)}.`}
            </div>

            <p className="total">
              Estimated total:{" "}
              <b>
                {hasRentalOption ? money(total) : "Not Available"}
              </b>

              {hasRentalOption && (
                <> for {days} day(s). Final quote is confirmed on WhatsApp.</>
              )}
            </p>

            <button
              className="btn btn-red btn-block"
              type="button"
              onClick={startBooking}
              disabled={!hasRentalOption || busy}
            >
              {!hasRentalOption
                ? "Currently Unavailable"
                : busy
                  ? "Unavailable on selected dates"
                  : `Book now on WhatsApp (${self ? "self drive" : "with driver"})`}
            </button>

            <button
              className="btn btn-black btn-block book-btn email-book-btns"
              type="button"
              onClick={startEmailBooking}
              disabled={!hasRentalOption || busy}
            >
              {!hasRentalOption
                ? "Currently Unavailable"
                : busy
                  ? "Unavailable to book"
                  : `Book via Email (${self ? "self drive" : "with driver"})`}
            </button>

            <p className="fine">
              No login needed. We confirm details with you on WhatsApp.
            </p>
          </div>

          <div className="panel">
            <h2>Availability calendar</h2>

            <div className="legend">
              <span>
                <i className="sw free"></i>Free
              </span>

              <span>
                <i className="sw booked"></i>Booked
              </span>

              <span>
                <i className="sw picked"></i>Your dates
              </span>
            </div>

            <div className="calendars">{calendar}</div>

            <p className="fine">
              Booked days update as new bookings are confirmed.
            </p>
          </div>
        </section>

        <p className="back-row">
          <a
            className="btn btn-ghost"
            href="/#fleet"
            onClick={goToFleet}
          >
            ← Back to all cars
          </a>
        </p>
      </main>

      <footer className="foot small-foot">
        <div className="wrap foot-bottom">
          © {new Date().getFullYear()} Al Buraak. Car rental in Lahore.
          Self drive or with driver.
        </div>

        <div className="wrap footer-social">
          {[
            ["Instagram", settings.instagram],
            ["Facebook", settings.facebook],
            ["TikTok", settings.tiktok],
            ["YouTube", settings.youtube],
            ["LinkedIn", settings.linkedin],
          ]
            .map(([name, url]) => [name, normalizeUrl(url)])
            .filter(([, url]) => url)
            .map(([name, url]) => (
              <a
                key={name}
                href={url}
                target="_blank"
                rel="noopener noreferrer"
              >
                {name}
              </a>
            ))}
        </div>
      </footer>
    </div>
  );
}