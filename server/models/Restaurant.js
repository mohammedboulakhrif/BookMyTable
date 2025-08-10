const mongoose = require('mongoose');

const timeSlotSchema = new mongoose.Schema({
    datetime: {
        type: String,  // Store as ISO string (YYYY-MM-DDTHH:mm:00)
        required: true,
        validate: {
            validator: function(v) {
                return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00$/.test(v);
            },
            message: props => `${props.value} n'est pas une date valide au format YYYY-MM-DDTHH:mm:00!`
        }
    },
    isOpen: {
        type: Boolean,
        required: true,
        default: true
    },
    tablesAvailable: {
        type: Number,
        required: true,
        min: 0
    }
});

const restaurantSchema = new mongoose.Schema({
    name: {
        type: String,
        required: true
    },
    description: {
        type: String,
        required: true
    },
    cuisine: {
        type: String,
        required: true
    },
    nombreDeTables: {
        type: Number,
        required: true,
        min: 1,
        default: 1
    },
    priceRange: {
        type: String,
        enum: ['€', '€€', '€€€', '€€€€'],
        default: '€'
    },
    address: {
        street: {
            type: String,
            required: true
        },
        city: {
            type: String,
            required: true
        },
        zipCode: {
            type: String,
            required: true
        },
        country: {
            type: String,
            default: 'France'
        }
    },
    image: {
        type: String,
        default: ''
    },
    owner: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    timeSlots: [timeSlotSchema],
    rating: {
        type: Number,
        default: 0,
        min: 0,
        max: 5
    },
    totalRatings: {
        type: Number,
        default: 0
    },
    averageRating: {
        type: Number,
        default: 0,
        min: 0,
        max: 5
    },
    reviewCount: {
        type: Number,
        default: 0,
        min: 0
    }
}, {
    timestamps: true
});

// Méthode statique pour supprimer un restaurant et ses données associées
restaurantSchema.statics.deleteRestaurantAndRelated = async function(restaurantId) {
    const MenuItem = mongoose.model('MenuItem');
    const Reservation = mongoose.model('Reservation');
    
    // Supprimer les données associées et le restaurant
    await Promise.all([
        MenuItem.deleteMany({ restaurant: restaurantId }),
        Reservation.deleteMany({ restaurant: restaurantId }),
        this.findByIdAndDelete(restaurantId)
    ]);
};

const Restaurant = mongoose.model('Restaurant', restaurantSchema);
module.exports = Restaurant; 