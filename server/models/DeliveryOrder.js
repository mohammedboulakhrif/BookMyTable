const mongoose = require('mongoose');

const deliveryOrderSchema = new mongoose.Schema({
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    restaurant: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Restaurant',
        required: true
    },
    items: [{
        menuItem: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'MenuItem',
            required: true
        },
        quantity: {
            type: Number,
            required: true,
            min: 1
        },
        price: {
            type: Number,
            required: true,
            min: 0
        }
    }],
    deliveryAddress: {
        street: {
            type: String,
            required: true
        },
        city: {
            type: String,
            required: true
        },
        postalCode: {
            type: String,
            required: true
        },
        additionalInfo: String
    },
    phoneNumber: {
        type: String,
        required: true
    },
    total: {
        type: Number,
        required: true,
        min: 0,
        default: function() {
            return this.items.reduce((total, item) => {
                return total + (item.price * item.quantity);
            }, 0);
        }
    },
    deliveryFee: {
        type: Number,
        required: true,
        default: 5.00 // Frais de livraison par défaut
    },
    orderStatus: {
        type: String,
        enum: ['pending', 'confirmed', 'preparing', 'out_for_delivery', 'delivered', 'cancelled'],
        default: 'pending'
    },
    paymentStatus: {
        type: String,
        enum: ['pending', 'paid'],
        default: 'pending'
    },
    paypalOrderId: {
        type: String
    },
    paymentDetails: {
        method: {
            type: String,
            enum: ['paypal'],
            required: true
        },
        transactionId: {
            type: String
        },
        paymentDate: {
            type: Date
        }
    },
    estimatedDeliveryTime: {
        type: Date
    },
    emailSent: {
        type: Boolean,
        default: false
    }
}, {
    timestamps: true
});

// Middleware pour calculer le total avant la sauvegarde
deliveryOrderSchema.pre('save', function(next) {
    if (this.isModified('items') || this.isModified('deliveryFee')) {
        const itemsTotal = this.items.reduce((total, item) => {
            return total + (item.price * item.quantity);
        }, 0);
        this.total = itemsTotal + this.deliveryFee;
    }
    next();
});

module.exports = mongoose.model('DeliveryOrder', deliveryOrderSchema); 