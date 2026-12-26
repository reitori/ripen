# title-words.json

What the words of a video's title say about it: something to learn from, music, a game or sports. It holds 24,000 words and pairs of words with a weight for each question, and none of the titles themselves. `main/titles.js` reads it.

It was learned in December 2026 from the titles and categories of 560,000 public YouTube videos, with a linear model for each question (logistic regression, trained so that no channel is in both the training and the test part). The titles come from two data sets, both under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/):

- YouNiverse, by Manoel Horta Ribeiro and Robert West (https://zenodo.org/record/4650046), as hosted at https://huggingface.co/datasets/matcav/youniverse
- sponsorblock-youtube-metadata-2024, by ScriptSmith, at https://huggingface.co/datasets/ScriptSmith/sponsorblock-youtube-metadata-2024

Changes: only titles in English were used, at most 60 to 80 for each channel, and only the weights were kept.
