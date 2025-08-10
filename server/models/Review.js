const mongoose = require('mongoose');

const reviewSchema = new mongoose.Schema({
  restaurantId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Restaurant',
    required: true
  },
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  rating: {
    type: Number,
    required: true,
    min: 0,
    max: 5
  },
  comment: {
    type: String,
    required: false,
    maxLength: 1000
  },
  createdAt: {
    type: Date,
    default: Date.now
  }
});

// Index pour optimiser les requêtes
reviewSchema.index({ restaurantId: 1, userId: 1 }, { unique: true });

// Méthode statique pour calculer la moyenne des notes d'un restaurant
reviewSchema.statics.getAverageRating = async function(restaurantId) {
  const result = await this.aggregate([
    {
      $match: { restaurantId: new mongoose.Types.ObjectId(restaurantId) }
    },
    {
      $group: {
        _id: '$restaurantId',
        averageRating: { $avg: '$rating' },
        reviewCount: { $sum: 1 }
      }
    }
  ]);

  return result.length > 0 ? result[0] : { averageRating: 0, reviewCount: 0 };
};

// Middleware pour mettre à jour la moyenne des notes du restaurant
reviewSchema.post('save', async function() {
  const Restaurant = mongoose.model('Restaurant');
  const stats = await this.constructor.getAverageRating(this.restaurantId);
  
  await Restaurant.findByIdAndUpdate(this.restaurantId, {
    averageRating: stats.averageRating,
    reviewCount: stats.reviewCount
  });
});

reviewSchema.post('remove', async function() {
  const Restaurant = mongoose.model('Restaurant');
  const stats = await this.constructor.getAverageRating(this.restaurantId);
  
  await Restaurant.findByIdAndUpdate(this.restaurantId, {
    averageRating: stats.averageRating,
    reviewCount: stats.reviewCount
  });
});

const Review = mongoose.model('Review', reviewSchema);

module.exports = Review; 