import mongoose from 'mongoose';

const carSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
    maxlength: 100
  },

  seats: {
    type: Number,
    min: 1,
    max: 20,
    default: 5
  },

 category: {
  type: String,
  enum: [
    "Honda",
    "Toyota",
    "Suzuki",
    "KIA",
    "Hyundai",
    "MG",
    "Changan",
    "BMW",
    "Mercedes",
    "Other"
  ],
  required: true
},

  trans: {
    type: String,
    enum: ['Automatic', 'Manual'],
    default: 'Automatic'
  },

  fuel: {
    type: String,
    enum: ['Petrol', 'Diesel', 'CNG', 'Hybrid', 'Electric'],
    default: 'Petrol'
  },

  self: {
    type: Number,
    required: true,
    min: 0
  },

  driver: {
    type: Number,
    required: true,
    min: 0
  },

  desc: {
    type: String,
    default: '',
    maxlength: 1500
  },

  // Main image (backward compatibility)
  img: {
    type: String,
    default: '/images/car.webp'
  },
  // Cloudinary image IDs
  cloudinaryPublicIds: {
  type: [String],
  default: []
},

  // Multiple car images (maximum 4)
  images: {
    type: [{ type: String, trim: true }],
    default: [],
    validate: {
      validator: function (value) {
        return value.length <= 4;
      },
      message: 'A car can have a maximum of 4 images.'
    }
  },

  color: {
    type: String,
    trim: true,
    default: ''
  },

  booked: {
    type: [mongoose.Schema.Types.Mixed],
    default: []
  },

  isAvailable: {
    type: Boolean,
    default: true
  },
  discount: {
  type: Number,
  default: 0,
  min: 0,
  max: 100
},

}, {
  timestamps: true
},
);

export default mongoose.model('Car', carSchema);