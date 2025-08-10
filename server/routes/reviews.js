const express = require('express');
const router = express.Router();
const Review = require('../models/Review');
const Restaurant = require('../models/Restaurant');
const auth = require('../middleware/auth');

// Créer un nouvel avis
router.post('/', auth, async (req, res) => {
  try {
    const { restaurantId, rating, comment } = req.body;
    const userId = req.user.id;

    // Vérifier si l'utilisateur a déjà donné un avis pour ce restaurant
    const existingReview = await Review.findOne({ restaurantId, userId });
    if (existingReview) {
      return res.status(400).json({ message: 'Vous avez déjà donné un avis pour ce restaurant' });
    }

    // Créer le nouvel avis
    const review = new Review({
      restaurantId,
      userId,
      rating,
      comment
    });

    await review.save();

    res.status(201).json(review);
  } catch (error) {
    console.error('Erreur lors de la création de l\'avis:', error);
    res.status(500).json({ message: 'Erreur lors de la création de l\'avis' });
  }
});

// Obtenir tous les avis d'un restaurant
router.get('/restaurant/:restaurantId', async (req, res) => {
  try {
    const reviews = await Review.find({ restaurantId: req.params.restaurantId })
      .populate('userId', 'name email')
      .sort({ createdAt: -1 });

    res.json(reviews);
  } catch (error) {
    console.error('Erreur lors de la récupération des avis:', error);
    res.status(500).json({ message: 'Erreur lors de la récupération des avis' });
  }
});

// Modifier un avis
router.put('/:id', auth, async (req, res) => {
  try {
    const { rating, comment } = req.body;
    const review = await Review.findOne({ _id: req.params.id, userId: req.user.id });

    if (!review) {
      return res.status(404).json({ message: 'Avis non trouvé ou non autorisé' });
    }

    review.rating = rating;
    review.comment = comment;
    await review.save();

    res.json(review);
  } catch (error) {
    console.error('Erreur lors de la modification de l\'avis:', error);
    res.status(500).json({ message: 'Erreur lors de la modification de l\'avis' });
  }
});

// Supprimer un avis
router.delete('/:id', auth, async (req, res) => {
  try {
    const review = await Review.findById(req.params.id)
      .populate('restaurantId', 'owner');

    if (!review) {
      return res.status(404).json({ message: 'Avis non trouvé' });
    }

    // Vérifier si l'utilisateur est le propriétaire de l'avis OU le propriétaire du restaurant
    const isOwner = review.userId.toString() === req.user._id.toString();
    const isRestaurantOwner = review.restaurantId && 
      review.restaurantId.owner && 
      review.restaurantId.owner.toString() === req.user._id.toString();

    if (!isOwner && !isRestaurantOwner) {
      return res.status(403).json({ message: 'Non autorisé à supprimer cet avis' });
    }

    await Review.findByIdAndDelete(req.params.id);
    res.json({ message: 'Avis supprimé avec succès' });
  } catch (error) {
    console.error('Erreur lors de la suppression de l\'avis:', error);
    res.status(500).json({ message: 'Erreur lors de la suppression de l\'avis' });
  }
});

module.exports = router; 