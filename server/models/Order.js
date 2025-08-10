const mongoose = require('mongoose');

const orderSchema = new mongoose.Schema({
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    reservation: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Reservation',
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
    orderStatus: {
        type: String,
        enum: ['pending', 'preparing', 'ready', 'served', 'cancelled'],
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
            enum: ['paypal', 'card', 'cash'],
            required: true
        },
        transactionId: {
            type: String
        },
        paymentDate: {
            type: Date
        }
    },
    emailSent: {
        type: Boolean,
        default: false
    }
}, {
    timestamps: true
});

// Middleware pour calculer le total avant la sauvegarde
orderSchema.pre('save', function(next) {
    if (this.isModified('items')) {
        this.total = this.items.reduce((total, item) => {
            return total + (item.price * item.quantity);
        }, 0);
    }
    next();
});

module.exports = mongoose.model('Order', orderSchema); 